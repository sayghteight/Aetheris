package com.aetheria.editor

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.appcompat.app.AppCompatActivity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.PermissionState
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

/**
 * Los argumentos que llegan desde Rust.
 *
 * El canal es por donde vuelve la voz: Kotlin escribe en el lo que oye y
 * el frontend lo va leyendo.
 */
@InvokeArg
class SpeechStartArgs {
    lateinit var language: String
    lateinit var channel: Channel
}

/**
 * El dictado por voz con el motor del sistema.
 *
 * `SpeechRecognizer` reconoce una frase cada vez y se para: para que el
 * dictado sea continuo, al terminar cada frase se vuelve a poner a
 * escuchar. Los resultados parciales se mandan mientras el autor habla, que
 * es lo que ve en el panel de abajo.
 */
@TauriPlugin(
    permissions = [
        Permission(alias = "microphone", strings = [Manifest.permission.RECORD_AUDIO])
    ]
)
class SpeechPlugin(private val activity: Activity) : Plugin(activity) {
    /** El canal por el que se manda lo que se oye. */
    private var channel: Channel? = null

    /** El idioma del dictado. */
    private var language = "es-ES"

    /** El reconocedor en marcha. */
    private var recognizer: SpeechRecognizer? = null

    /** Si el autor sigue dictando. */
    private var listening = false

    /** Los fallos seguidos sin oir nada: si se repiten, se para. */
    private var fallos = 0

    private val handler = Handler(Looper.getMainLooper())

    /**
     * Empieza a dictar.
     *
     * Si el microfono todavia no esta permitido, se pide el permiso y se
     * sigue con `permisoResuelto`.
     */
    @Command
    fun start(invoke: Invoke) {
        if (listening) {
            invoke.reject("Ya hay un dictado en marcha")
            return
        }

        val args = invoke.parseArgs(SpeechStartArgs::class.java)
        channel = args.channel
        language = args.language

        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            invoke.reject("Este dispositivo no tiene motor de voz")
            return
        }

        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            empezar()
            invoke.resolve()
        } else {
            requestPermissionForAlias("microphone", invoke, "permisoResuelto")
        }
    }

    /** El permiso del microfono ya esta resuelto. */
    @PermissionCallback
    fun permisoResuelto(invoke: Invoke) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            empezar()
            invoke.resolve()
        } else {
            invoke.reject("Aetheria necesita permiso para usar el microfono")
        }
    }

    /** Deja de dictar. */
    @Command
    fun stop(invoke: Invoke) {
        parar()
        invoke.resolve()
    }

    /**
     * En que estado esta el permiso del microfono.
     *
     * `granted` esta concedido, `prompt` se puede pedir y `denied` el
     * usuario lo ha rechazado (Android ya no mostraria el dialogo).
     */
    @Command
    fun status(invoke: Invoke) {
        val estado = when (getPermissionState("microphone")) {
            PermissionState.GRANTED -> "granted"
            PermissionState.DENIED -> "denied"
            else -> "prompt"
        }

        val resultado = JSObject()
        resultado.put("permission", estado)
        resultado.put("supported", SpeechRecognizer.isRecognitionAvailable(activity))
        invoke.resolve(resultado)
    }

    /**
     * Abre los ajustes de la aplicacion en Android.
     *
     * Es la salida cuando el usuario ha denegado el microfono: Android ya
     * no vuelve a mostrar el dialogo y solo se puede cambiar desde aqui.
     */
    @Command
    fun openSettings(invoke: Invoke) {
        try {
            val intent = Intent(
                android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                android.net.Uri.fromParts("package", activity.packageName, null)
            )
            intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(intent)
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject("No se pudieron abrir los ajustes de la aplicacion")
        }
    }

    /**
     * La aplicacion se va a segundo plano: el microfono se suelta, que es
     * lo que pide Android.
     */
    override fun onPause(activity: AppCompatActivity) {
        super.onPause(activity)
        if (listening) {
            parar()
            enviar("stopped", "")
        }
    }

    /** Pone el microfono a escuchar. */
    private fun empezar() {
        soltarReconocedor()
        listening = true
        fallos = 0

        val recognizer = SpeechRecognizer.createSpeechRecognizer(activity)
        recognizer.setRecognitionListener(oyente)
        this.recognizer = recognizer
        recognizer.startListening(intencion())
        enviar("started", "")
    }

    /** La intencion que le dice al motor que y como queremos oir. */
    private fun intencion(): Intent =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
            )
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            // Los resultados parciales son los que se ven mientras se habla.
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.packageName)
        }

    /**
     * Vuelve a poner el microfono a escuchar.
     *
     * El motor reconoce una frase y se para, asi que hay que volver a
     * arrancarlo. Se espera un poco porque el motor se ocupa: si se le
     * llama enseguida dice que esta ocupado.
     */
    private fun reiniciar() {
        if (!listening) return

        handler.postDelayed({
            if (!listening) return@postDelayed

            try {
                recognizer?.cancel()
                recognizer?.startListening(intencion())
            } catch (error: Exception) {
                enviarError("unknown")
                parar()
            }
        }, 400)
    }

    /** Suelta el microfono. */
    private fun parar() {
        listening = false
        handler.removeCallbacksAndMessages(null)
        soltarReconocedor()
    }

    /** Destruye el reconocedor, si lo hay. */
    private fun soltarReconocedor() {
        val recognizer = this.recognizer
        this.recognizer = null
        try {
            recognizer?.cancel()
        } catch (_: Exception) {
            // Nada que hacer.
        }
        try {
            recognizer?.destroy()
        } catch (_: Exception) {
            // Nada que hacer.
        }
    }

    /** Manda un trozo de voz. */
    private fun enviar(tipo: String, texto: String) {
        val canal = channel ?: return
        val mensaje = JSObject()
        mensaje.put("type", tipo)
        mensaje.put("text", texto)
        canal.send(mensaje)
    }

    /** Manda un aviso de que algo ha ido mal. */
    private fun enviarError(tipo: String) {
        val canal = channel ?: return
        val mensaje = JSObject()
        mensaje.put("type", "error")
        mensaje.put("kind", tipo)
        canal.send(mensaje)
    }

    /** Lo que el motor oye. */
    private val oyente = object : RecognitionListener {
        override fun onResults(results: Bundle?) {
            val texto = textoDe(results)
            if (texto.isNotEmpty()) {
                enviar("final", texto)
            }
            fallos = 0
            reiniciar()
        }

        override fun onPartialResults(partialResults: Bundle?) {
            val texto = textoDe(partialResults)
            if (texto.isNotEmpty()) {
                enviar("interim", texto)
            }
        }

        override fun onError(error: Int) {
            when (error) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> {
                    enviarError("permission")
                    parar()
                }

                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_SERVER -> {
                    enviarError("network")
                    parar()
                }

                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> reiniciar()

                // Un silencio o algo que no se ha entendido no es un fallo:
                // el motor se vuelve a poner.
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> {
                    fallos = 0
                    reiniciar()
                }

                else -> {
                    // Aqui si hay algo raro: si se repite, se para.
                    fallos++
                    if (fallos > 6) {
                        enviarError("unknown")
                        parar()
                    } else {
                        reiniciar()
                    }
                }
            }
        }

        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rms: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }

    /** Lo que el motor ha entendido de un resultado. */
    private fun textoDe(results: Bundle?): String =
        results
            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            ?.firstOrNull()
            ?: ""
}
