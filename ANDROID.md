# 📱 Aetheria en Android

Aetheria corre en Android como aplicación nativa: la misma interfaz, el mismo
motor de escritura y la misma base de datos SQLite, empaquetados en un APK.
La interfaz se adapta al teléfono (menú lateral plegable, objetivos táctiles de
44 px, pulsación larga en lugar de clic derecho) y las rutas de datos cambian:
en Android la aplicación usa su directorio privado, porque no existe la carpeta
de configuración del usuario.

---

## 📋 Qué hace falta

| Herramienta | Versión | Notas |
|---|---|---|
| Node.js | 18+ | igual que en el escritorio |
| Rust | 1.77+ | con los targets de Android instalados |
| JDK | 17 o 21 | el que use Android Studio |
| Android SDK | platform 37, build-tools 36 | `ANDROID_HOME` apuntando a él |
| Android NDK | 30.0.15729638 | el que usa el proyecto generado |
| Rust targets | `aarch64-linux-android` | para ARM64 (móviles actuales) |

En Windows:

```powershell
# Targets de Rust para Android
rustup target add aarch64-linux-android

# El JDK lo usa Gradle
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.11.10-hotspot"
```

---

## 🔨 Compilar el APK

El proyecto de Android ya está generado y versionado en
`src-tauri/gen/android/`. Para compilar:

```powershell
npm install
npx tauri android build --debug --apk --target aarch64
```

El APK sale en:

```
src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

Opciones útiles:

```powershell
# Un solo ABI (mas rapido: solo compila el que se instala)
npx tauri android build --debug --apk --target aarch64 --split-per-abi

# Release (minificado, con el script de firma)
npx tauri android build --apk --target aarch64

# Con salida a un dispositivo conectado por USB
npx tauri android dev
```

---

## 📲 Probarlo en el móvil

### Opción A — Con cable USB (adb)

La más cómoda durante el desarrollo: se reinstala con un comando.

```powershell
# 1. Activar "Depuración USB" en el móvil
#    Ajustes > Acerca del teléfono > pulsar 7 veces "Número de compilación"
#    Ajustes > Opciones de desarrollador > Depuración USB

# 2. Conectar el móvil y aceptar la huella

# 3. Comprobar que adb lo ve
adb devices

# 4. Instalar
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

Para recargar la aplicación sin reinstalar el APK entero:

```powershell
npx tauri android dev
```

### Opción B — Pasando el APK a mano

1. Copiar el `.apk` al móvil (cable, Drive, WhatsApp, el que sea).
2. Abrirlo desde el explorador de archivos del teléfono.
3. Android va a pedir permiso para "instalar apps de orígenes desconocidos" →
   darlo para la app que abre el archivo (Archivos de Google).
4. Instalar y abrir.

> El APK de debug está firmado con la clave de depuración de Android, que es
> pública. Android no deja instalarlo sin pedir ese permiso, pero no hay
> ningún problema de seguridad: la clave es del propio SDK.

### Ver los logs

```powershell
adb logcat | Select-String "Aetheria|aetheria|tauri"
```

---

## 📂 Dónde quedan los datos en el móvil

Los datos viven en el directorio privado de la aplicación:

```
/data/user/0/com.aetheria.editor/files/
├── app_settings.json     ← ajustes de la aplicación
├── recent_projects.json  ← proyectos recientes
├── backups/              ← copias de seguridad
├── projects/             ← novelas creadas dentro de la app
└── sagas/                ← carpetas de saga
```

Ese directorio es interno del sandbox: otras aplicaciones no lo ven y se
borra al desinstalar. Android hace copias de seguridad automáticas de esta
carpeta si la opción está activada en Ajustes > Copia de seguridad.

### Traer una novela del escritorio

Como la aplicación no puede leer el disco del teléfono libremente, el camino
es el selector de archivos nativo de Android:

1. Pasar el `.aer` al móvil (cable USB, Drive, correo…).
2. En Aetheria, **Abrir proyecto** → el selector de archivos.
3. Elegir el `.aer`.

Al abrirlo, la aplicación **copia** el archivo a su carpeta interna y abre la
copia: SQLite necesita un archivo de verdad, y el URI que devuelve Android no
lo es. El original queda intacto donde estaba.

Las sagas funcionan igual: se crean dentro de la aplicación, con su carpeta
`novels/` y su manifiesto, y las novelas se pueden añadir con **Añadir
novela** desde la vista general de la saga.

---

## 🔄 Qué cambia respecto al escritorio

| | Escritorio | Android |
|---|---|---|
| Menú lateral | columna fija de 192 px | cajón plegable (☰) |
| Clic derecho | menú contextual | pulsación larga (500 ms) |
| Atajos Ctrl | todos disponibles | solo los que da el teclado en pantalla |
| Guardar | Ctrl+S | botón 💾 en la barra del editor |
| Ortografía | motor propio (typo-js) | corrector nativo del sistema |
| Arrastrar tarjetas | con el ratón | con el dedo (asa de 44 px) |
| Exportar | se elige la ruta | se elige con el selector nativo |
| Actualizaciones | instalador propio | desde la tienda o reinstalando el APK |
| Abrir carpeta | explorador del sistema | no hay (los datos son privados) |
| Tamaño de ventana | ajustable | lo pone el sistema |

El corrector nativo se activa en Android a propósito: con el dedo no hay
tecla Ctrl, y las sugerencias del teclado del sistema son de las pocas ayudas
que compensan esa falta.

---

## ⚠️ Limitaciones conocidas

- **El autoactualizador no funciona en Android.** `install_app_update` descarga
  un instalador de escritorio y reinicia la aplicación. En Android hay que
  instalar el APK a mano o publicarlo en la tienda. El diálogo de
  actualización se oculta en móvil.
- **No se puede elegir una carpeta.** El plugin de diálogo de Tauri no
  implementa el selector de carpetas en Android. Por eso las sagas y las
  novelas nuevas se crean dentro de la carpeta de la aplicación.
- **La confirmación al cerrar no existe en Android.** Bloquear el cierre
  dejaría al usuario atrapado, así que en móvil la aplicación se cierra con el
  botón de atrás del sistema. La copia de seguridad final sí se guarda.
- **El APK de debug no está optimizado.** La versión de release reduce el
  binario y aplica R8.

---

## 📁 Estructura del proyecto Android

```
src-tauri/gen/android/
├── app/
│   ├── build.gradle.kts          ← compileSdk, minSdk 24, flavors por ABI
│   └── src/main/
│       ├── AndroidManifest.xml
│       └── java/com/aetheria/editor/MainActivity.kt
├── buildSrc/                     ← plugin de Gradle que invoca cargo
├── build.gradle.kts              ← AGP 9.5.2, Kotlin 2.2.10
└── gradlew                       ← wrapper (Gradle 9.9.2)
```

La biblioteca nativa se compila desde Rust con cargo; el plugin de Gradle lo
invoca una vez por cada ABI. El resultado es un `.so` por arquitectura dentro
del APK.

---

## 🔧 Añadir una capacidad nueva (permisos)

Los permisos de Tauri se declaran por plataforma en `src-tauri/capabilities/`:

- `default.json` → solo escritorio (`linux`, `macOS`, `windows`)
- `mobile.json` → solo Android e iOS

Si se añade un permiso nuevo hay que ponerlo en el fichero que corresponda, o
en los dos si la función sirve en ambas plataformas.

---

## 📚 Más información

- [Documentación de Tauri v2 para Android](https://v2.tauri.app/start/prerequisites/#android)
- [Capacidades y permisos](https://v2.tauri.app/security/capabilities/)
