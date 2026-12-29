package com.aetheria.editor

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    ocultarBarrasDelSistema()
  }

  /**
   * Al volver a la aplicacion (o al desbloquear la pantalla) el sistema
   * vuelve a mostrar las barras: hay que esconderlas otra vez.
   */
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) ocultarBarrasDelSistema()
  }

  /**
   * Esconde las barras del sistema: la de estado de arriba (la del reloj y la
   * bateria) y la de navegacion de abajo.
   *
   * Aetheria es una aplicacion de escribir: la pantalla entera es para el
   * texto. Un deslizamiento desde el borde las muestra un momento y se
   * vuelven a esconder solas, asi que no se pierde el reloj del todo.
   */
  private fun ocultarBarrasDelSistema() {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    val controlador = WindowInsetsControllerCompat(window, window.decorView)
    controlador.hide(WindowInsetsCompat.Type.systemBars())
    controlador.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
  }
}
