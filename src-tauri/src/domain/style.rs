//! Analisis de estilo del manuscrito.
//!
//! Aqui vive la logica que lee el manuscrito y tella como esta escrito:
//! frases que se repiten, muletillas, palabras que se repiten dentro de la
//! misma escena y un resumen de como se reparten las palabras.
//!
//! No hay SQL ni Tauri aqui: el comando `get_style_report` lee las escenas y
//! llama a `analyze_scenes`, que solo trabaja con texto. Asi la parte
//! interesante se puede probar con un texto plano.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// ─── Formas de los datos ──────────────────────────────────────────────────────

/// Una escena donde aparece algo que se repite.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SceneHit {
    /// Id de la escena, para poder abrirla.
    pub id: String,
    /// Titulo de la escena.
    pub title: String,
    /// Cuantas veces sale en esa escena.
    pub count: usize,
    /// Un trozo de texto con la aparicion, para reconocerla de un vistazo.
    pub sample: String,
}

/// Una frase del manuscrito que se repite.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepeatedPhrase {
    /// La frase, tal y como aparece la primera vez.
    pub phrase: String,
    /// Cuantas veces sale en el manuscrito.
    pub count: usize,
    /// Las escenas en las que sale.
    pub scenes: Vec<SceneHit>,
}

/// Una muletilla: una palabra o expresion que se usa de mas.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FillerWord {
    /// La muletilla.
    pub word: String,
    /// Cuantas veces sale en el manuscrito.
    pub count: usize,
    /// Las escenas en las que sale, con las veces en cada una.
    pub scenes: Vec<SceneHit>,
    /// Expresiones que podrian ocuparle el lugar, cuando las hay.
    pub suggestions: Vec<String>,
}

/// Una palabra que se repite dentro de la misma escena.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepeatedWord {
    pub word: String,
    /// Cuantas veces sale en esa escena.
    pub count: usize,
    pub scene_id: String,
    pub scene_title: String,
    /// Un trozo de texto con la aparicion.
    pub sample: String,
    /// Palabras que podrian ocupar su lugar, cuando las hay.
    pub suggestions: Vec<String>,
}

/// Un verbo de narracion que se repite en el manuscrito.
///
/// El escritor cuenta la historia con estos verbos: si salen todos los dias,
/// la prosa se vuelve monotona. Cada uno lleva las alternativas que suelen
/// usarse en su lugar.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NarrationVerb {
    /// El verbo, como aparece en el manuscrito.
    pub verb: String,
    /// Cuantas veces sale en todo el manuscrito.
    pub count: usize,
    /// Verbos que podrian ocuparse su lugar.
    pub suggestions: Vec<String>,
}

/// Una palabra y cuantas veces sale en el manuscrito.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WordFrequency {
    pub word: String,
    pub count: usize,
}

/// El informe de estilo del manuscrito.
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StyleReport {
    /// Palabras del manuscrito.
    pub total_words: usize,
    /// Oraciones contadas.
    pub total_sentences: usize,
    /// Palabras por frase, de media.
    pub average_sentence_length: f64,
    /// Porcentaje de palabras que estan en un rayo de dialogo.
    pub dialogue_share: f64,
    /// Adverbios que se han encontrado.
    pub adverb_count: usize,
    /// Escenas con texto que se han analizado.
    pub scene_count: usize,
    /// Frases que se repiten, de la mas repetida a la menos.
    pub repeated_phrases: Vec<RepeatedPhrase>,
    /// Muletillas, de la mas usada a la menos.
    pub filler_words: Vec<FillerWord>,
    /// Palabras que se repiten dentro de una misma escena.
    pub repeated_words: Vec<RepeatedWord>,
    /// Verbos de narracion que se repiten en todo el manuscrito.
    pub narration_verbs: Vec<NarrationVerb>,
    /// Palabras mas usadas del manuscrito, sin las funcionales.
    pub top_words: Vec<WordFrequency>,
}

/// Una escena con su texto, tal y como se analiza.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SceneText {
    pub id: String,
    pub title: String,
    pub text: String,
}

// ─── Constantes ───────────────────────────────────────────────────────────────

/// Longitud de la frase repetida mas corta que se busca.
const MIN_PHRASE_WORDS: usize = 4;

/// Longitud de la frase repetida mas larga que se busca.
const MAX_PHRASE_WORDS: usize = 8;

/// Veces que tiene que repetirse una frase para entrar en el informe.
const MIN_PHRASE_REPEATS: usize = 2;

/// Palabras significativas que tiene que tener una frase para que interese.
const MIN_MEANINGFUL_WORDS: usize = 2;

/// Veces que tiene que repetirse una palabra dentro de una misma escena.
const MIN_WORD_REPEATS: usize = 4;

/// Cuantas frases repetidas se devuelven como mucho.
const MAX_REPEATED_PHRASES: usize = 25;

/// Cuantas palabras repetidas se devuelven como mucho.
const MAX_REPEATED_WORDS: usize = 40;

/// Cuantas palabras mas usadas se devuelven.
const MAX_TOP_WORDS: usize = 25;

/// Palabras que no cuentan como repetidas porque son las palabras de la
/// lengua, no las del escritor.
const STOP_WORDS: &[&str] = &[
    // espanol
    "de", "la", "que", "el", "en", "los", "se", "del", "las", "un", "por", "con", "no", "una",
    "su", "para", "es", "al", "lo", "como", "mas", "pero", "sus", "le", "ya", "este", "si",
    "porque", "esta", "entre", "cuando", "muy", "sin", "sobre", "tambien", "me", "hasta", "hay",
    "donde", "quien", "desde", "todo", "nos", "durante", "todos", "uno", "les", "ni", "contra",
    "otros", "ese", "eso", "ante", "ellos", "esto", "mi", "antes", "algunos", "que", "unos", "yo",
    "otro", "otras", "otra", "el", "tanto", "esa", "estos", "mucho", "quienes", "nada",
    "muchos", "cual", "poco", "ella", "estar", "estas", "algunas", "algo", "nosotros", "mis",
    "tu", "tus", "usted", "ustedes", "aquel", "aquella", "aquellos", "sino", "hacia", "tras",
    "durante", "mediante", "segun", "casi", "bastante", "pues",
    // ingles
    "the", "a", "an", "and", "or", "but", "if", "of", "at", "by", "for", "with", "about",
    "against", "between", "into", "through", "during", "before", "after", "above", "below", "to",
    "from", "up", "down", "in", "out", "on", "off", "over", "under", "then", "once", "here",
    "there", "when", "where", "why", "how", "all", "any", "both", "each", "few", "more", "most",
    "other", "some", "such", "no", "nor", "not", "only", "own", "same", "so", "than", "too",
    "very", "can", "will", "just", "should", "now", "is", "are", "was", "were", "be", "been",
    "being", "have", "has", "had", "having", "do", "does", "did", "doing", "would", "could",
    "may", "might", "must", "shall", "i", "me", "my", "myself", "we", "our", "ours",
    "ourselves", "you", "your", "yours", "yourself", "he", "him", "his", "himself", "she", "her",
    "hers", "herself", "it", "its", "itself", "they", "them", "their", "theirs", "themselves",
    "as", "because", "until", "while", "what", "which", "who", "whom", "this", "that", "these",
    "those", "am", "s", "t",
];

/// Muletillas: palabras y expresiones que se repiten sin decir nada.
///
/// Se comparan sin tildes y en minusculas, asi que `solo` y `sólo` cuentan
/// como la misma muletilla.
const FILLER_WORDS: &[&str] = &[
    // espanol
    "un poco",
    "de repente",
    "de pronto",
    "de hecho",
    "de alguna manera",
    "de alguna forma",
    "del tiempo",
    "a la vez",
    "al final",
    "por fin",
    "por supuesto",
    "sin embargo",
    "en efecto",
    "en el fondo",
    "mas o menos",
    "tal vez",
    "un momento",
    "un rato",
    "apenas",
    "realmente",
    "entonces",
    "asi",
    "solo",
    "solamente",
    "unicamente",
    "bastante",
    "muy",
    "mas",
    "ya",
    "cosa",
    "cosas",
    "tipo",
    "quizas",
    "asi que",
    // ingles
    "just",
    "really",
    "very",
    "quite",
    "actually",
    "suddenly",
    "somehow",
    "somewhat",
    "kind of",
    "sort of",
    "a bit",
    "in fact",
    "of course",
    "at the same time",
    "literally",
    "basically",
    "essentially",
];

/// Palabras que acaban en `-ly` pero no son adverbios.
const NOT_ADVERBS: &[&str] = &[
    "family", "only", "early", "lonely", "ugly", "holy", "silly", "friendly", "likely", "lovely",
    "lively", "elderly", "lonely", "assembly", "supply", "apply", "reply", "ally", "jelly",
];

/// Alternativas para cada muletilla.
///
/// Son candidatas, no certezas: dependen del registro y de la frase donde
/// caen, asi que el escritor es quien decide. Se comparan sin tildes.
const FILLER_ALTERNATIVES: &[(&str, &[&str])] = &[
    // espanol
    ("un poco", &["apenas", "levemente", "un tanto", "algo"]),
    ("de repente", &["de golpe", "sin aviso", "de improviso", "de pronto"]),
    ("de pronto", &["de golpe", "sin aviso", "de improviso", "de repente"]),
    ("de hecho", &["en realidad", "ciudadamente", "en efecto"]),
    ("de alguna manera", &["de alguna forma", "de un modo u otro", "como fuera"]),
    ("de alguna forma", &["de alguna manera", "de un modo u otro", "como fuera"]),
    ("del tiempo", &["entretanto", "mientras tanto", "en el entretanto"]),
    ("a la vez", &["al mismo tiempo", "a un tiempo", "juntas"]),
    ("al final", &["al cabo", "con el tiempo", "a la postre"]),
    ("por fin", &["al fin", "por fin", "llegando a ser"]),
    ("por supuesto", &["naturalmente", "como es lógico", "evidentemente"]),
    ("sin embargo", &["no obstante", "aun así", "con todo"]),
    ("en efecto", &["en realidad", "de hecho", "ciudadamente"]),
    ("en el fondo", &["en el fondo de cuentas", "a la larga", "con el tiempo"]),
    ("mas o menos", &["aproximadamente", "del orden de", "alrededor de"]),
    ("tal vez", &["quizás", "a lo mejor", "posiblemente"]),
    ("quizas", &["tal vez", "a lo mejor", "posiblemente"]),
    ("un momento", &["un instante", "un segundo", "un rato"]),
    ("un rato", &["un momento", "un rato largo", "un buen rato"]),
    ("apenas", &["casi", "difícilmente", "a duras penas"]),
    ("realmente", &["de verdad", "ciudadamente", "en serio"]),
    ("entonces", &["así", "en aquel momento", "acto seguido"]),
    ("así", &["de ese modo", "de aquella manera", "de tal manera"]),
    ("solo", &["únicamente", "solamente", "meramente"]),
    ("solamente", &["únicamente", "solo", "meramente"]),
    ("unicamente", &["solo", "solamente", "meramente"]),
    ("bastante", &["muy", "de sobra", "en demasia"]),
    ("muy", &["bastante", "en extremo", "de lo más"]),
    ("más", &["aún más", "en mayor medida", "más todavía"]),
    ("ya", &["entonces", "para entonces", "en aquel momento"]),
    ("cosa", &["asunto", "elemento", "detalle"]),
    ("cosas", &["asuntos", "elementos", "detalles"]),
    ("tipo", &["clase de", "semejante a", "parecido a"]),
    ("así que", &["por lo tanto", "de modo que", "y entonces"]),
    // ingles
    ("just", &["simply", "only", "merely"]),
    ("really", &["truly", "genuinely", "indeed"]),
    ("very", &["extremely", "rather", "deeply"]),
    ("quite", &["rather", "fairly", "pretty"]),
    ("actually", &["in fact", "to be honest", "in reality"]),
    ("suddenly", &["without warning", "all of a sudden", "abruptly"]),
    ("somehow", &["in some way", "for some reason", "one way or another"]),
    ("somewhat", &["a little", "rather", "fairly"]),
    ("kind of", &["a bit", "somewhat", "rather"]),
    ("sort of", &["a bit", "somewhat", "rather"]),
    ("a bit", &["slightly", "somewhat", "a little"]),
    ("in fact", &["actually", "indeed", "as a matter of fact"]),
    ("of course", &["naturally", "as you might expect", "certainly"]),
    ("at the same time", &["meanwhile", "at once", "simultaneously"]),
    ("literally", &["exactly", "precisely", "in fact"]),
    ("basically", &["essentially", "in short", "more or less"]),
    ("essentially", &["basically", "in effect", "for the most part"]),
];

/// Verbos de narracion que se repiten, con las alternativas que suelen usarse
/// en su lugar.
///
/// Estos verbos son los que cuentan la historia: si el manuscrito esta lleno de
/// `dijo` y `miro`, la prosa se vuelve plana aunque no haya ninguna frase
/// repetida.
const NARRATION_VERBS: &[(&str, &[&str])] = &[
    // espanol
    ("dijo", &["respondió", "añadió", "replicó", "murmuró", "exclamó", "insistió"]),
    ("murmuró", &["susurró", "cuchicheó", "habló bajo"]),
    ("susurró", &["murmuró", "cuchicheó", "habló bajo"]),
    ("habló", &["dialogó", "tomó la palabra", "se dirigió a"]),
    ("miró", &["observó", "contempló", "reparó en", "fijó la vista"]),
    ("observó", &["contempló", "vio", "reparó en"]),
    ("vio", &["observó", "contempló", "percibió"]),
    ("caminó", &["avanzó", "anduvo", "recorrió", "siguió adelante"]),
    ("corrió", &["se precipitó", "salió disparada", "aceleró el paso"]),
    ("abrió", &["empujó", "levantó", "despachó"]),
    ("cerró", &["tapó", "selló", "echó el cerrojo"]),
    ("volvió", &["regresó", "retrocedió", "se giró"]),
    ("salió", &["se marchó", "partió", "cruzó la puerta"]),
    ("entró", &["pasó", "se coló", "apareció"]),
    ("tomó", &["cogió", "agarró", "alcanzó"]),
    ("pensó", &["razonó", "se dijo", "reflexionó"]),
    ("supo", &["lo supo", "se cercioró", "lo entendió"]),
    ("quiso", &["intentó", "decidió", "se atrevió"]),
    ("sintió", &["percibió", "notó", "le embargó"]),
    ("lloró", &["se echó a llorar", "se le saltaron las lágrimas"]),
    ("gritó", &["aulló", "bramó", "chilló"]),
    ("esperó", &["se quedó", "aguardó", "hizo tiempo"]),
    ("buscó", &["registró", "indagó", "rastreó"]),
    ("encontró", &["halló", "topó con", "se topó con"]),
    ("dejó", &["soltó", "abandonó", "plantó"]),
    ("oyó", &["escuchó", "percibió", "le llegó"]),
    ("preguntó", &["inquirió", "consultó", "interrogó"]),
    ("llegó", &["alcanzó", "se plantó en", "hizo punta en"]),
    // ingles
    ("said", &["replied", "answered", "added", "murmured", "shouted"]),
    ("looked", &["watched", "glanced", "observed", "studied"]),
    ("watched", &["observed", "followed", "regarded"]),
    ("walked", &["trudged", "wandered", "strolled", "headed"]),
    ("went", &["headed", "set off", "departed", "moved"]),
    ("turned", &["pivoted", "swivelled", "veered"]),
    ("opened", &["pushed open", "unsealed", "swung open"]),
    ("closed", &["shut", "sealed", "latched"]),
    ("came", &["arrived", "approached", "drew near"]),
    ("left", &["departed", "walked away", "quit"]),
    ("took", &["grabbed", "seized", "picked up"]),
    ("thought", &["considered", "mused", "reflected"]),
    ("knew", &["realised", "understood", "grasped"]),
    ("wanted", &["longed for", "wished", "yearned"]),
    ("felt", &["sensed", "noticed", "experienced"]),
    ("laughed", &["chuckled", "snorted", "cackled"]),
    ("cried", &["wept", "sobbed", "teared up"]),
    ("shouted", &["yelled", "bellowed", "hollered"]),
    ("whispered", &["murmured", "breathed", "hushed"]),
    ("waited", &["lingered", "tarried", "stalled"]),
    ("heard", &["caught", "made out", "listened to"]),
    ("saw", &["spotted", "made out", "glimpsed"]),
    ("found", &["discovered", "came across", "uncovered"]),
    ("asked", &["inquired", "questioned", "enquired"]),
    ("answered", &["replied", "responded", "retorted"]),
];

/// Veces que tiene que salir un verbo de narracion para entrar en el informe.
const MIN_NARRATION_COUNT: usize = 5;

// ─── Analisis ─────────────────────────────────────────────────────────────────

/// Una palabra del texto y el punto donde empieza.
///
/// Guardar la posicion permite recortar el trozo de texto que rodea a una
/// aparicion, para que el escritor reconozca de un vistazo donde se repite.
#[derive(Clone, Debug)]
pub struct Token {
    pub text: String,
    /// Offset en bytes dentro del texto original.
    pub start: usize,
}

/// Separa el texto en palabras, conservando el caso original.
///
/// Se quedan las letras con sus tildes (la palabra `café` es una palabra) y los
/// apostrofos del interior (`don't` es una palabra, no dos).
pub fn tokenize(text: &str) -> Vec<Token> {
    let mut tokens: Vec<Token> = Vec::new();
    let mut current = String::new();
    let mut start = 0usize;

    for (offset, ch) in text.char_indices() {
        if ch.is_alphabetic() {
            if current.is_empty() {
                start = offset;
            }
            current.push(ch);
        } else if (ch == '\'' || ch == '\u{2019}') && !current.is_empty() {
            current.push('\'');
        } else if !current.is_empty() {
            tokens.push(Token {
                text: std::mem::take(&mut current),
                start,
            });
        }
    }

    if !current.is_empty() {
        tokens.push(Token {
            text: current,
            start,
        });
    }

    tokens
}

/// Quita las tildes y pasa a minusculas, para comparar palabras.
fn sin_tildes(word: &str) -> String {
    word.to_lowercase()
        .chars()
        .filter_map(|ch| match ch {
            'á' | 'à' | 'ä' | 'â' => Some('a'),
            'é' | 'è' | 'ë' | 'ê' => Some('e'),
            'í' | 'ì' | 'ï' | 'î' => Some('i'),
            'ó' | 'ò' | 'ö' | 'ô' => Some('o'),
            'ú' | 'ù' | 'ü' | 'û' => Some('u'),
            'ñ' => Some('n'),
            'ç' => Some('c'),
            other => Some(other),
        })
        .collect()
}

/// Si una palabra es de la lengua y no del escritor.
fn is_stop_word(word: &str) -> bool {
    STOP_WORDS.contains(&sin_tildes(word).as_str())
}

/// Si una palabra parece un adverbio.
fn is_adverb(word: &str) -> bool {
    let plain = sin_tildes(word);

    if plain.len() > 5 && plain.ends_with("mente") {
        return true;
    }

    if plain.len() > 4 && plain.ends_with("ly") && !NOT_ADVERBS.contains(&plain.as_str()) {
        return true;
    }

    false
}

/// Alternativas que suelen usarse en lugar de una muletilla.
fn filler_suggestions(word: &str) -> Vec<String> {
    let key = sin_tildes(word);

    FILLER_ALTERNATIVES
        .iter()
        .find(|(name, _)| sin_tildes(name) == key)
        .map(|(_, alternatives)| alternatives.iter().map(|alt| alt.to_string()).collect())
        .unwrap_or_default()
}

/// Alternativas que suelen usarse en lugar de un verbo de narracion.
fn narration_suggestions(word: &str) -> Vec<String> {
    let key = sin_tildes(word);

    NARRATION_VERBS
        .iter()
        .find(|(name, _)| sin_tildes(name) == key)
        .map(|(_, alternatives)| alternatives.iter().map(|alt| alt.to_string()).collect())
        .unwrap_or_default()
}

/// Cuenta las oraciones del texto.
///
/// Una_oracion termina en punto, exclamacion, interrogacion o puntos
/// suspensivos, y solo cuenta si lo que viene despues es un espacio o se
/// acaba el texto: asi los `Sr.` no parten la frase.
pub fn count_sentences(text: &str) -> usize {
    let mut count = 0;
    let mut chars = text.chars().peekable();

    while let Some(ch) = chars.next() {
        if matches!(ch, '.' | '!' | '?' | '\u{2026}') {
            match chars.peek() {
                None => count += 1,
                Some(&next) if next.is_whitespace() => count += 1,
                _ => {}
            }
        }
    }

    count
}

/// Cuenta las palabras que estan en un rayo de dialogo.
///
/// Un rayo es una linea que empieza por comillas o por raya: es la convencion
/// que usa la app al escribir dialogos.
pub fn count_dialogue_words(text: &str) -> usize {
    let mut total = 0;

    for line in text.lines() {
        let trimmed = line.trim_start();
        let es_dialogo = trimmed.starts_with('\u{00AB}')
            || trimmed.starts_with('"')
            || trimmed.starts_with('\u{201C}')
            || trimmed.starts_with('\u{2014}');

        if es_dialogo {
            total += line.split_whitespace().count();
        }
    }

    total
}

/// Cuenta las muletillas de una escena.
///
/// Devuelve, para cada muletilla, las veces que sale y donde esta su primera
/// aparicion (como indices de palabra). Las muletillas de varias palabras se
/// buscan como n-gramas de hasta tres palabras.
fn count_fillers(tokens: &[Token]) -> HashMap<String, (usize, usize, usize)> {
    let mut counts: HashMap<String, (usize, usize, usize)> = HashMap::new();
    let plain: Vec<String> = tokens.iter().map(|token| sin_tildes(&token.text)).collect();

    for size in 1..=3usize {
        if tokens.len() < size {
            break;
        }

        for start in 0..=(tokens.len() - size) {
            let frase = plain[start..start + size].join(" ");

            if let Some(canonica) = FILLER_WORDS.iter().find(|f| **f == frase) {
                let entry = counts
                    .entry(canonica.to_string())
                    .or_insert((0, start, start + size));
                entry.0 += 1;
            }
        }
    }

    counts
}

/// Ajusta un indice de bytes al principio de un caracter.
fn al_limite_de_caracter(texto: &str, mut indice: usize) -> usize {
    while indice > 0 && !texto.is_char_boundary(indice) {
        indice -= 1;
    }

    indice
}

/// Recorta el trozo de texto que rodea a una aparicion.
///
/// El escritor necesita reconocer la frase de un vistazo: por eso sale el
/// texto de verdad, con su puntuacion, y no las palabras sueltas.
fn extract_sample(text: &str, tokens: &[Token], from: usize, to: usize) -> String {
    if tokens.is_empty() || from >= tokens.len() {
        return String::new();
    }

    let inicio = tokens[from].start;
    let fin = if to < tokens.len() { tokens[to].start } else { text.len() };

    let desde = al_limite_de_caracter(text, inicio.saturating_sub(80));
    let hasta = al_limite_de_caracter(text, (fin + 80).min(text.len()));

    let mut trozo = text[desde..hasta]
        .replace(['\n', '\r', '\t'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");

    if desde > 0 {
        trozo = format!("…{trozo}");
    }
    if hasta < text.len() {
        trozo = format!("{trozo}…");
    }

    trozo
}

/// Como aparece una frase repetida dentro de una escena.
struct PhraseScene {
    /// Indice de la escena en la lista del manuscrito.
    scene_index: usize,
    /// Veces que sale en esa escena.
    count: usize,
    /// Donde sale por primera vez, como indice de palabra.
    first_start: usize,
    /// Cuantas palabras tiene la frase.
    size: usize,
}

/// Estado de una frase que se repite.
struct PhraseHit {
    /// Veces que sale en todo el manuscrito.
    count: usize,
    /// La frase, tal y como aparece la primera vez.
    original: String,
    /// En que escenas sale y cuantas veces en cada una.
    scenes: Vec<PhraseScene>,
}

/// Estado de una muletilla en todo el manuscrito.
struct FillerState {
    /// Veces que sale en todo el manuscrito.
    count: usize,
    /// Las escenas donde sale, con las veces en cada una.
    scenes: Vec<SceneHit>,
}

/// Analiza el manuscrito y devuelve el informe de estilo.
pub fn analyze_scenes(scenes: &[SceneText]) -> StyleReport {
    let mut report = StyleReport {
        scene_count: scenes.len(),
        ..Default::default()
    };

    let mut total_words = 0usize;
    let mut total_sentences = 0usize;
    let mut dialogue_words = 0usize;
    let mut adverb_count = 0usize;

    let mut global_counts: HashMap<String, usize> = HashMap::new();
    let mut phrase_hits: HashMap<String, PhraseHit> = HashMap::new();
    let mut filler_hits: HashMap<String, FillerState> = HashMap::new();
    let mut repeated_words: Vec<RepeatedWord> = Vec::new();

    // Las palabras de cada escena, para poder recortar el fragmento de texto
    // de una aparicion cuando ya se sepa que interesa.
    let mut scene_tokens: Vec<Vec<Token>> = Vec::with_capacity(scenes.len());

    for (scene_index, scene) in scenes.iter().enumerate() {
        let tokens = tokenize(&scene.text);
        let plain: Vec<String> = tokens.iter().map(|token| sin_tildes(&token.text)).collect();

        total_words += tokens.len();
        total_sentences += count_sentences(&scene.text);
        dialogue_words += count_dialogue_words(&scene.text);
        adverb_count += tokens.iter().filter(|token| is_adverb(&token.text)).count();

        // Cuantas veces sale cada palabra en la escena y donde sale la primera.
        let mut scene_counts: HashMap<String, (usize, usize)> = HashMap::new();
        for (index, token) in tokens.iter().enumerate() {
            let entry = scene_counts
                .entry(token.text.to_lowercase())
                .or_insert((0, index));
            entry.0 += 1;
            *global_counts
                .entry(sin_tildes(&token.text))
                .or_insert(0) += 1;
        }

        // Palabras que se repiten dentro de la misma escena.
        for (word, (count, first_index)) in &scene_counts {
            if *count >= MIN_WORD_REPEATS && !is_stop_word(word) {
                repeated_words.push(RepeatedWord {
                    word: word.clone(),
                    count: *count,
                    scene_id: scene.id.clone(),
                    scene_title: scene.title.clone(),
                    sample: extract_sample(
                        &scene.text,
                        &tokens,
                        *first_index,
                        *first_index + 1,
                    ),
                    suggestions: narration_suggestions(word),
                });
            }
        }

        // Muletillas de la escena.
        for (filler, (count, start, end)) in count_fillers(&tokens) {
            let entry = filler_hits
                .entry(filler)
                .or_insert_with(|| FillerState {
                    count: 0,
                    scenes: Vec::new(),
                });
            entry.count += count;
            entry.scenes.push(SceneHit {
                id: scene.id.clone(),
                title: scene.title.clone(),
                count,
                sample: extract_sample(&scene.text, &tokens, start, end),
            });
        }

        // Frases que se repiten: n-gramas de cuatro a ocho palabras.
        for size in MIN_PHRASE_WORDS..=MAX_PHRASE_WORDS {
            if tokens.len() < size {
                break;
            }

            for start in 0..=(tokens.len() - size) {
                let clave = plain[start..start + size].join(" ");

                // Una frase que solo son palabras de la lengua no dice nada.
                let significativas = plain[start..start + size]
                    .iter()
                    .filter(|word| !is_stop_word(word))
                    .count();
                if significativas < MIN_MEANINGFUL_WORDS {
                    continue;
                }

                let original = tokens[start..start + size]
                    .iter()
                    .map(|token| token.text.clone())
                    .collect::<Vec<_>>()
                    .join(" ");
                let hit = phrase_hits
                    .entry(clave)
                    .or_insert_with(|| PhraseHit {
                        count: 0,
                        original: original.clone(),
                        scenes: Vec::new(),
                    });
                hit.count += 1;

                // Como aparece en esta escena: cuantas veces y donde la primera.
                match hit
                    .scenes
                    .iter_mut()
                    .find(|state| state.scene_index == scene_index)
                {
                    Some(state) => state.count += 1,
                    None => hit.scenes.push(PhraseScene {
                        scene_index,
                        count: 1,
                        first_start: start,
                        size,
                    }),
                }
            }
        }

        scene_tokens.push(tokens);
    }

    report.total_words = total_words;
    report.total_sentences = total_sentences;
    report.average_sentence_length = if total_sentences > 0 {
        total_words as f64 / total_sentences as f64
    } else {
        0.0
    };
    report.dialogue_share = if total_words > 0 {
        dialogue_words as f64 / total_words as f64 * 100.0
    } else {
        0.0
    };
    report.adverb_count = adverb_count;

    // Frases repetidas: primero las mas repetidas y, a igualdad, las mas
    // largas. Se descarta una frase que este metida dentro de otra que ya ha
    // salido, para no repetir la misma idea dos veces.
    let mut phrases: Vec<RepeatedPhrase> = phrase_hits
        .into_iter()
        .filter(|(_, hit)| hit.count >= MIN_PHRASE_REPEATS)
        .map(|(_, hit)| RepeatedPhrase {
            phrase: hit.original,
            count: hit.count,
            scenes: hit
                .scenes
                .into_iter()
                .map(|state| {
                    let scene = &scenes[state.scene_index];
                    let tokens = &scene_tokens[state.scene_index];

                    SceneHit {
                        id: scene.id.clone(),
                        title: scene.title.clone(),
                        count: state.count,
                        sample: extract_sample(
                            &scene.text,
                            tokens,
                            state.first_start,
                            state.first_start + state.size,
                        ),
                    }
                })
                .collect(),
        })
        .collect();

    phrases.sort_by(|a, b| {
        b.count
            .cmp(&a.count)
            .then_with(|| b.phrase.len().cmp(&a.phrase.len()))
            .then_with(|| a.phrase.cmp(&b.phrase))
    });

    let mut selected: Vec<RepeatedPhrase> = Vec::new();
    for phrase in phrases {
        let es_subfrase = selected.iter().any(|other| {
            other.phrase.len() > phrase.phrase.len()
                && other
                    .phrase
                    .to_lowercase()
                    .contains(&phrase.phrase.to_lowercase())
        });

        if !es_subfrase {
            selected.push(phrase);
        }

        if selected.len() >= MAX_REPEATED_PHRASES {
            break;
        }
    }
    report.repeated_phrases = selected;

    // Muletillas, de la mas usada a la menos.
    let mut fillers: Vec<FillerWord> = filler_hits
        .into_iter()
        .map(|(word, state)| FillerWord {
            suggestions: filler_suggestions(&word),
            word,
            count: state.count,
            scenes: state.scenes,
        })
        .collect();
    fillers.sort_by(|a, b| {
        b.count
            .cmp(&a.count)
            .then_with(|| a.word.cmp(&b.word))
    });
    report.filler_words = fillers;

    // Palabras repetidas dentro de una escena.
    repeated_words.sort_by(|a, b| {
        b.count
            .cmp(&a.count)
            .then_with(|| a.word.cmp(&b.word))
            .then_with(|| a.scene_title.cmp(&b.scene_title))
    });
    repeated_words.truncate(MAX_REPEATED_WORDS);
    report.repeated_words = repeated_words;

    // Verbos de narracion: los que cuentan la historia una y otra vez. Se
    // cuentan en todo el manuscrito, no por escena, porque lo que molesta es
    // el mismo verbo repetido de capitulo en capitulo.
    let mut narration: Vec<NarrationVerb> = NARRATION_VERBS
        .iter()
        .filter_map(|(verb, alternatives)| {
            let count = global_counts.get(&sin_tildes(verb)).copied().unwrap_or(0);

            if count < MIN_NARRATION_COUNT {
                return None;
            }

            Some(NarrationVerb {
                verb: verb.to_string(),
                count,
                suggestions: alternatives.iter().map(|alt| alt.to_string()).collect(),
            })
        })
        .collect();
    narration.sort_by(|a, b| {
        b.count
            .cmp(&a.count)
            .then_with(|| a.verb.cmp(&b.verb))
    });
    report.narration_verbs = narration;

    // Palabras mas usadas, sin las palabras de la lengua.
    let mut top: Vec<WordFrequency> = global_counts
        .into_iter()
        .filter(|(word, _)| !is_stop_word(word) && word.len() > 2)
        .map(|(word, count)| WordFrequency { word, count })
        .collect();
    top.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.word.cmp(&b.word)));
    top.truncate(MAX_TOP_WORDS);
    report.top_words = top;

    report
}

// ─── Pruebas ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn escena(id: &str, title: &str, text: &str) -> SceneText {
        SceneText {
            id: id.to_string(),
            title: title.to_string(),
            text: text.to_string(),
        }
    }

    #[test]
    fn el_tokenizador_separa_las_palabras_y_respeta_tildes() {
        let tokens = tokenize("El café está allí, don't-touch. ¡Sí!");
        let palabras: Vec<&str> = tokens.iter().map(|token| token.text.as_str()).collect();

        assert_eq!(palabras, vec!["El", "café", "está", "allí", "don't", "touch", "Sí"]);
        // Cada palabra guarda donde empieza, para poder recortar el texto.
        assert_eq!(tokens[1].start, 3);
    }

    #[test]
    fn una_frase_repetida_en_dos_escenas_se_detecta() {
        let escenas = vec![
            escena(
                "s1",
                "Uno",
                "El barco se alejo despacio mientras la niebla subia. Nadie dijo nada.",
            ),
            escena(
                "s2",
                "Dos",
                "Caminaba por el muelle. El barco se alejo despacio mientras la niebla subia.",
            ),
        ];

        let informe = analyze_scenes(&escenas);
        let frase = informe
            .repeated_phrases
            .iter()
            .find(|p| p.phrase.to_lowercase().contains("el barco se alejo"));

        assert!(frase.is_some(), "la frase repetida deberia salir");
        let frase = frase.unwrap();
        assert_eq!(frase.count, 2);
        assert_eq!(frase.scenes.len(), 2);
        assert_eq!(frase.scenes[0].id, "s1");
        assert_eq!(frase.scenes[0].title, "Uno");
        assert_eq!(frase.scenes[0].count, 1);
        assert_eq!(frase.scenes[1].id, "s2");
        // El fragmento enseña donde aparece la frase.
        assert!(frase.scenes[1].sample.contains("barco"));
    }

    #[test]
    fn una_frase_repetida_dentro_de_una_escena_suma_las_sus_veces() {
        let escenas = vec![escena(
            "s1",
            "Uno",
            "El barco se alejo despacio mientras la niebla subia. El barco se alejo despacio mientras la niebla subia.",
        )];

        let informe = analyze_scenes(&escenas);
        let frase = informe
            .repeated_phrases
            .iter()
            .find(|p| p.phrase.to_lowercase().contains("el barco se alejo"));

        assert!(frase.is_some());
        let frase = frase.unwrap();
        assert_eq!(frase.count, 2);
        assert_eq!(frase.scenes.len(), 1);
        assert_eq!(frase.scenes[0].count, 2);
    }

    #[test]
    fn una_frase_que_no_se_repite_no_sale() {
        let escenas = vec![
            escena("s1", "Uno", "La ventana daba al patio y habia una silla rota."),
            escena("s2", "Dos", "Salio corriendo hasta la esquina del barrio."),
        ];

        let informe = analyze_scenes(&escenas);

        assert!(informe.repeated_phrases.is_empty());
    }

    #[test]
    fn las_muletillas_se_cuentan_y_se_suman_por_escena() {
        let escenas = vec![
            escena("s1", "Uno", "De pronto, un poco de ruido. Un poco de ruido otra vez."),
            escena("s2", "Dos", "De pronto algo mas."),
        ];

        let informe = analyze_scenes(&escenas);
        let de_pronto = informe
            .filler_words
            .iter()
            .find(|f| f.word == "de pronto");
        let un_poco = informe.filler_words.iter().find(|f| f.word == "un poco");

        assert_eq!(de_pronto.unwrap().count, 2);
        assert_eq!(de_pronto.unwrap().scenes.len(), 2);
        assert_eq!(de_pronto.unwrap().scenes[0].id, "s1");
        assert_eq!(de_pronto.unwrap().scenes[0].count, 1);
        assert_eq!(de_pronto.unwrap().scenes[1].id, "s2");
        assert_eq!(un_poco.unwrap().count, 2);
        assert_eq!(un_poco.unwrap().scenes.len(), 1);
        assert_eq!(un_poco.unwrap().scenes[0].count, 2);
        // El fragmento dice donde esta la muletilla.
        assert!(un_poco.unwrap().scenes[0].sample.contains("ruido"));
    }

    #[test]
    fn las_palabras_repetidas_solo_cuentan_dentro_de_la_misma_escena() {
        let escenas = vec![
            escena("s1", "Uno", "casa casa casa casa"),
            escena("s2", "Dos", "casa y mas casa"),
        ];

        let informe = analyze_scenes(&escenas);
        let casa = informe
            .repeated_words
            .iter()
            .find(|w| w.word == "casa" && w.scene_id == "s1");

        assert!(casa.is_some());
        assert_eq!(casa.unwrap().count, 4);
        assert!(casa.unwrap().sample.contains("casa"));
        assert!(!informe
            .repeated_words
            .iter()
            .any(|w| w.word == "casa" && w.scene_id == "s2"));
    }

    #[test]
    fn las_palabras_de_la_lengua_no_cuentan_como_repetidas() {
        let escenas = vec![escena("s1", "Uno", "de la de la de la de la de la de la de la")];

        let informe = analyze_scenes(&escenas);

        assert!(informe.repeated_words.is_empty());
    }

    #[test]
    fn las_palabras_mas_usadas_ignoran_las_funcionales() {
        let escenas = vec![escena("s1", "Uno", "el gato dormia y la luz entraba despacio")];

        let informe = analyze_scenes(&escenas);
        let palabras: Vec<&str> = informe.top_words.iter().map(|w| w.word.as_str()).collect();

        assert!(palabras.contains(&"gato"));
        assert!(palabras.contains(&"dormia"));
        assert!(!palabras.contains(&"el"));
        assert!(!palabras.contains(&"y"));
    }

    #[test]
    fn el_dialogo_se_cuenta_segun_los_rayos() {
        let escenas = vec![escena(
            "s1",
            "Uno",
            "El viento soplaba.\n\u{00AB}Hola\u{00BB} dijo ella.\nLa puerta se cerro.",
        )];

        let informe = analyze_scenes(&escenas);

        // Diez palabras en el texto, tres de ellas en el rayo de dialogo.
        assert_eq!(informe.total_words, 10);
        assert!((informe.dialogue_share - 30.0).abs() < 0.1);
    }

    #[test]
    fn la_longitud_media_de_frase_se_calcula() {
        let escenas = vec![escena("s1", "Uno", "Una frase aqui. Otra frase mas larga aqui.")];

        let informe = analyze_scenes(&escenas);

        assert_eq!(informe.total_sentences, 2);
        assert!((informe.average_sentence_length - 4.0).abs() < 0.1);
    }

    #[test]
    fn los_adverbios_se_cuentan() {
        let escenas = vec![escena("s1", "Uno", "Corrio rapidamente y hablo claramente. Slowly.")];

        let informe = analyze_scenes(&escenas);

        assert_eq!(informe.adverb_count, 3);
    }

    #[test]
    fn un_manuscrito_vacio_no_rompe_nada() {
        let informe = analyze_scenes(&[]);

        assert_eq!(informe.total_words, 0);
        assert_eq!(informe.total_sentences, 0);
        assert_eq!(informe.average_sentence_length, 0.0);
        assert!(informe.repeated_phrases.is_empty());
    }

    #[test]
    fn las_muletillas_traen_alternativas() {
        let escenas = vec![escena("s1", "Uno", "un poco de ruido y un poco mas")];

        let informe = analyze_scenes(&escenas);
        let muletilla = informe.filler_words.iter().find(|f| f.word == "un poco");

        assert!(muletilla.is_some());
        let sugerencias = &muletilla.unwrap().suggestions;
        assert!(sugerencias.contains(&"apenas".to_string()));
        assert!(sugerencias.contains(&"levemente".to_string()));
    }

    #[test]
    fn una_palabra_repetida_sin_alternativas_no_inventa_ninguna() {
        let escenas = vec![escena("s1", "Uno", "casa casa casa casa")];

        let informe = analyze_scenes(&escenas);
        let palabra = informe.repeated_words.iter().find(|w| w.word == "casa");

        assert!(palabra.is_some());
        assert!(palabra.unwrap().suggestions.is_empty());
    }

    #[test]
    fn los_verbos_de_narracion_repetidos_se_detectan() {
        let escenas = vec![escena(
            "s1",
            "Uno",
            "dijo. dijo. dijo. dijo. dijo. dijo.",
        )];

        let informe = analyze_scenes(&escenas);
        let verbo = informe.narration_verbs.iter().find(|v| v.verb == "dijo");

        assert!(verbo.is_some());
        assert_eq!(verbo.unwrap().count, 6);
        assert!(verbo.unwrap().suggestions.contains(&"respondió".to_string()));
    }

    #[test]
    fn un_verbio_de_narracion_que_no_se_repite_no_sale() {
        let escenas = vec![escena("s1", "Uno", "dijo una vez y nada mas.")];

        let informe = analyze_scenes(&escenas);

        assert!(informe.narration_verbs.is_empty());
    }

    #[test]
    fn las_palabras_repetidas_de_un_verbo_traen_alternativas() {
        let escenas = vec![escena("s1", "Uno", "dijo, dijo, dijo, dijo.")];

        let informe = analyze_scenes(&escenas);
        let palabra = informe.repeated_words.iter().find(|w| w.word == "dijo");

        assert!(palabra.is_some());
        assert!(!palabra.unwrap().suggestions.is_empty());
    }

    #[test]
    fn el_fragmento_muestra_el_texto_que_rodea_la_aparicion() {
        let texto = "Esta frase inicial es lo bastante larga para que el recorte de la muestra tenga que empezar mas adelante de donde empieza el texto. La casa estaba en pie. Y detras de la casa habia un arbol enorme que hacia sombra en la tarde calurosa del verano.";
        let tokens = tokenize(texto);
        let inicio = tokens.iter().position(|t| t.text == "casa").unwrap();
        let muestra = extract_sample(texto, &tokens, inicio, inicio + 1);

        assert!(muestra.contains("casa"));
        assert!(muestra.contains("arbol"));
        assert!(muestra.starts_with('\u{2026}'), "el recorte marca el principio");
        assert!(muestra.ends_with('\u{2026}'), "el recorte marca el final");
    }
}
