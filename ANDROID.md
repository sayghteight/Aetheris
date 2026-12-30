# 📱 Aetheria en Android

Aetheria corre en Android como aplicación nativa: la misma interfaz, el mismo
motor de escritura y la misma base de datos SQLite, empaquetados en un APK.
La interfaz se adapta al teléfono (menú lateral plegable, objetivos táctiles de
44 px, pulsación larga en lugar de clic derecho) y las rutas de datos cambian:
en Android la aplicación usa su directorio privado, porque no existe la carpeta
de configuración del usuario.

La adaptación al móvil no se decide por la plataforma, sino por el **ancho** de
la pantalla. Es la misma regla que usa un móvil, una tablet y una ventana
estrecha del escritorio: a partir de 720 px el menú deja de ser una columna y
pasa a ser un cajón; las rejillas de tres columnas se apilan; los paneles
laterales se abren encima del contenido. Por eso una ventana estrecha del
escritorio también se ve bien, y por eso se puede comprobar sin teléfono.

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
npx tauri android build --apk --target aarch64 --split-per-abi
```

> La versión de **release** es la que conviene instalar en el móvil: la
> biblioteca nativa va optimizada y sin información de depuración. El APK
> de depuración se lleva casi 600 MB porque el perfil `dev` de Rust se
> guarda todo, y no es manejable ni para pasarlo por el cable.

### Firmar el APK

La compilación de release deja el APK **sin firmar** (no hay una clave de
publicación configurada). Para poder instalarlo a mano hay que firmarlo con
la clave de depuración de Android, que es pública:

```powershell
$bt = "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0"
$in = "src-tauri\gen\android\app\build\outputs\apk\arm64\release\app-arm64-release-unsigned.apk"

# Primero se alinea, y despues se firma.
& "$bt\zipalign.exe" -p -f 4 $in "$env:TEMP\aligned.apk"
& "$bt\apksigner.bat" sign `
  --ks "$env:USERPROFILE\.android\debug.keystore" `
  --ks-pass pass:android --key-pass pass:android `
  --ks-key-alias androiddebugkey `
  --out src-tauri\gen\android\app\build\outputs\apk\arm64\release\aetheria-arm64-release.apk `
  "$env:TEMP\aligned.apk"
```

El resultado son unos **33 MB**.

Opciones útiles:

```powershell
# Un solo ABI (mas rapido: solo compila el que se instala)
npx tauri android build --apk --target aarch64 --split-per-abi

# Con salida a un dispositivo conectado por USB
npx tauri android dev
```

> El APK es de ARM64, que es lo que llevan todos los móviles de los últimos
> años. Para un dispositivo de 32 bits hay que compilar con
> `--target armv7`.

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
adb install -r src-tauri/gen/android/app/build/outputs/apk/arm64/release/aetheria-arm64-release.apk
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

> El APK está firmado con la clave de depuración de Android, que es pública.
> Android no deja instalarlo sin pedir ese permiso, pero no hay ningún
> problema de seguridad: la clave es del propio SDK.

### Si algo va mal

```powershell
# Los logs de la aplicacion
adb logcat | Select-String "Aetheria|aetheria|tauri"

# Limpiar los datos y empezar de cero (borra las novelas del movil)
adb shell pm clear com.aetheria.editor
```

---

## 🖐 Las reglas del diseño en un móvil

Todo lo que decide la colocación sale de `src/utils/useResponsive.ts`:

| Constante | Significado |
|---|---|
| `ANCHO_ESTRECHO` (720 px) | a partir de aquí la interfaz se considera estrecha |
| `ANCHO_MEDIO` (1024 px) | a partir de aquí caben dos columnas holgadas |
| `useEsPantallaEstrecha()` | si la ventana es estrecha **ahora**, y se recalcula al girarla |
| `clasesDePanelLateral()` | las clases de un panel lateral: columna en escritorio, cajón en móvil |

Las reglas que se han seguido en todas las vistas:

- **El menú lateral es un cajón.** Oculto por defecto, sale con el botón ☰, el
  fondo se oscurece y un toque fuera lo cierra. En escritorio sigue siendo la
  columna de siempre.
- **Los paneles laterales no son columnas.** El árbol del manuscrito, el
  índice del universo y los paneles de propiedades se abren encima del
  contenido, a pantalla completa. En un móvil de 390 px no hay sitio para dos
  columnas.
- **Las rejillas se apilan.** `grid-cols-1 sm:grid-cols-2 md:grid-cols-3`:
  en el móvil una columna, y cada vez más columnas según el sitio.
- **Lo que no cabe, se desplaza solo.** Las tablas anchas viven dentro de un
  `overflow-x-auto`: se deslizan con el dedo sin que se mueva la página.
- **Nada de controles que solo salgan con el ratón.** Los que se escondían
  con `opacity-0` hasta pasar el cursor por encima ahora se ven siempre en
  móvil.
- **Los dedos, no el cursor.** Botones de 44 px de alto como mínimo, y las
  barras de formato y de pestañas se deslizan con el dedo por su cuenta.
- **El teclado del sistema no tapa el texto.** Los campos de letra pequeña se
  agrandan a 16 px: por debajo de eso, Android amplía la página al
  enfocarlos y ya no se ve lo que se está escribiendo.
- **El alto es el de la ventana, no el de la pantalla.** Se usa `dvh`, que
  tiene en cuenta la barra de direcciones del móvil al desplazarse.

---

## 🧪 Ver el diseño sin tener el móvil

Hay un banco de pruebas en `scripts/mobile-preview.mjs`: abre la aplicación en
un Chrome sin ventana, al tamaño de un teléfono, con el backend de Tauri
simulado, recorre todas las vistas del menú, guarda capturas y avisa de lo que
se sale de la pantalla.

```powershell
# En una terminal: el servidor de desarrollo
npm run dev

# En otra: las capturas y la lista de problemas
npm run mobile:preview -- --ancho 390 --alto 844
```

Las capturas quedan en `preview-mobile/`. Para mirar una sola vista:

```powershell
npm run mobile:preview -- --ancho 360 --secciones "Universo,Manuscrito" --salida preview-mobile/mi-prueba
```

Opciones útiles:

| Opción | Para qué |
|---|---|
| `--ancho` / `--alto` | tamaño del teléfono simulado (360×780 es un móvil pequeño) |
| `--secciones` | qué vistas recorrer, separadas por comas |
| `--puerto` | si hay otra medida corriendo a la vez, para no chocar |
| `--eula` | fuerza el diálogo de la licencia (la primera pantalla de una instalación nueva) |
| `--ua escritorio` | simula una ventana estrecha en vez de un móvil |

---

## ✅ Qué conviene mirar en el móvil

Una lista corta para probarlo en el teléfono sin perderse:

1. **La licencia** (solo la primera vez): tiene que leerse entera y aceptar.
2. **El menú ☰**: se abre, tapa el contenido y se cierra solo al elegir una
   vista.
3. **El manuscrito**: el árbol de capítulos se abre y se cierra, y el editor
   ocupa la pantalla entera.
4. **La barra de formato**: se desliza con el dedo; los botones tienen que
   distinguirse al tocarlos.
5. **El corkboard**: las tarjetas se pueden arrastrar con el dedo y la
   pulsación larga abre el menú.
6. **El universo**: la columna de categorías se abre como cajón.
7. **Exportar**: elegir destino con el selector de archivos del sistema.
8. **Rotar el teléfono**: todo debe recolocarse solo, sin recargar.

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
| Barra del sistema | la del escritorio | escondida (inmersivo) |

La aplicación se abre en **modo inmersivo**: la barra de estado del móvil (la
del reloj y la batería) y la de navegación no se ven, y la pantalla entera es
para el texto. Un deslizamiento desde el borde las muestra un momento y se
vuelven a esconder solas.

> Eso se hace en `MainActivity.kt`, en el proyecto de Android: la aplicación
> usa de borde a borde toda la pantalla y esconde las barras del sistema. La
> web lleva `viewport-fit=cover` en el `viewport` para poder usar esa zona, y
> el margen seguro (`env(safe-area-inset-*)`) aparta el contenido cuando las
> barras aparecen un momento, para que nada quede debajo.

El corrector nativo se activa en Android a propósito: con el dedo no hay
tecla Ctrl, y las sugerencias del teclado del sistema son de las pocas ayudas
que compensan esa falta.

---

## 🎙 Dictado por voz

En Android se puede escribir de viva voz: en el manuscrito, en los eventos de
la línea de tiempo y en las fichas del universo. El botón del micrófono está
junto a los campos de texto y, mientras se dicta, abajo aparece lo que se está
oyendo.

**Por qué hay un plugin propio.** El WebView del sistema no trae la API de
voz del navegador: Chromium la desactiva para los WebView
([bug 41172064](https://issues.chromium.org/issues/41172064)), así que
`webkitSpeechRecognition` existe pero no reconoce nada dentro de la
aplicación. El reconocimiento se hace con el motor del sistema,
`SpeechRecognizer`, desde una clase de Kotlin:

```
src-tauri/gen/android/app/src/main/java/com/aetheria/editor/SpeechPlugin.kt
```

El puente con Rust está en `src-tauri/src/speech.rs` (el plugin) y en
`src-tauri/src/commands/speech.rs` (los comandos `speech_start` y
`speech_stop`). La voz vuelve por un canal, que es lo que permite ver el
texto mientras se habla.

**El permiso.** `RECORD_AUDIO` está en el `AndroidManifest.xml` y lo pide el
propio plugin la primera vez que se pulsa el micrófono. Si se deniega, el
panel de abajo avisa y no hay que volver a pedirlo a mano.

**Cuándo se pide.** En Android los permisos nunca se piden al instalar: se
piden en el momento de usar la función, y solo la primera vez. Por eso
Aetheria no pregunta nada al abrirse. El flujo es:

1. Se pulsa el micrófono.
2. Aetheria explica qué va a hacer con el audio y por qué lo necesita
   («Dictar con la voz»).
3. Al continuar, Android muestra su propio diálogo de permiso.
4. Si el autor lo rechaza dos veces, Android deja de mostrarlo: Aetheria lo
   lleva a los ajustes de la aplicación, que es el único sitio donde se
   puede volver a dar.

| Estado del permiso | Qué hace Aetheria |
|---|---|
| Concedido | Dicta directamente |
| Sin pedir | Explica y pide |
| Denegado | Enlaza a los ajustes de la aplicación |

**Las órdenes.** Además del texto, se pueden decir órdenes. Una orden solo
cuenta si ocupa ella sola una frase: «Punto» al final de una frase pone un
punto, pero «El punto de la reunión» se escribe como texto normal.

| Orden | Qué hace |
|---|---|
| «nuevo párrafo» / «new paragraph» | Cierra el párrafo y abre otro |
| «nueva línea» / «new line» | Salta de línea en el mismo párrafo |
| «coma», «punto», «punto y coma» | El signo, con su espacio |
| «interrogación», «exclamación» | Abre la frase |
| «comilla», «guion» | El signo |
| «borrar» | Borra el último carácter |
| «borrar palabra» | Borra la última palabra |
| «borrar todo» | Borra todo lo escrito |

El motor del sistema ya devuelve el texto con su puntuación, así que las
órdenes de puntuación solo hacen falta cuando el autor habla muy rápido o el
motor no las reconoce.

**En el escritorio todavía no.** El botón no aparece: WebView2 no expone la
API de voz. La estructura está preparada (el módulo de voz habla con un
`VoiceProvider`, no con un motor concreto), así que añadir un motor de
escritorio es cambiar la fábrica de `src/features/voice/provider.ts`.

**Los permisos en Android, en general.** Android no pide nada al instalar
una aplicación: los permisos se piden en el momento de usar la función
correspondiente, y solo la primera vez. Es lo que hace el sistema con la
cámara o con la ubicación, y es lo que hace Aetheria con el micrófono. Los
permisos que se declaran en el `AndroidManifest.xml` son solo una
declaración de intención: sin ellos, Android deniega la función.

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
