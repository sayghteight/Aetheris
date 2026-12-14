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

/// Una frase del manuscrito que se repite.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepeatedPhrase {
    /// La frase, tal y como aparece la primera vez.
    pub phrase: String,
    /// Cuantas veces sale en el manuscrito.
    pub count: usize,
    /// Las escenas en las que sale.
    pub scenes: Vec<String>,
}

/// Una muletilla: una palabra o expresion que se usa de mas.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FillerWord {
    /// La muletilla.
    pub word: String,
    /// Cuantas veces sale en el manuscrito.
    pub count: usize,
    /// En cuantas escenas sale.
    pub scenes: usize,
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
    "durante", "mediante", "segun", "casi", "bastante", "pues", "quedo", "hizo", "dijo",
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

// ─── Analisis ─────────────────────────────────────────────────────────────────

/// Separa el texto en palabras, conservando el caso original.
///
/// Se quedan las letras con sus tildes (la palabra `café` es una palabra) y los
/// apostrofos del interior (`don't` es una palabra, no dos).
pub fn tokenize(text: &str) -> Vec<String> {
    let mut tokens: Vec<String> = Vec::new();
    let mut current = String::new();

    for ch in text.chars() {
        if ch.is_alphabetic() {
            current.push(ch);
        } else if (ch == '\'' || ch == '\u{2019}') && !current.is_empty() {
            current.push('\'');
        } else if !current.is_empty() {
            tokens.push(std::mem::take(&mut current));
        }
    }

    if !current.is_empty() {
        tokens.push(current);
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
/// Devuelve la muletilla canonica y las veces que sale. Las muletillas de
/// varias palabras se buscan como n-gramas de hasta tres palabras.
fn count_fillers(tokens: &[String]) -> HashMap<String, usize> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    let plain: Vec<String> = tokens.iter().map(|token| sin_tildes(token)).collect();

    for size in 1..=3usize {
        if tokens.len() < size {
            break;
        }

        for start in 0..=(tokens.len() - size) {
            let frase = plain[start..start + size].join(" ");

            if let Some(canonica) = FILLER_WORDS.iter().find(|f| **f == frase) {
                *counts.entry(canonica.to_string()).or_insert(0) += 1;
            }
        }
    }

    counts
}

/// Estado de una frase que se repite.
struct PhraseHit {
    count: usize,
    original: String,
    scenes: Vec<String>,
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
    let mut filler_hits: HashMap<String, (usize, Vec<String>)> = HashMap::new();
    let mut repeated_words: Vec<RepeatedWord> = Vec::new();

    for scene in scenes {
        let tokens = tokenize(&scene.text);
        let plain: Vec<String> = tokens.iter().map(|token| sin_tildes(token)).collect();

        total_words += tokens.len();
        total_sentences += count_sentences(&scene.text);
        dialogue_words += count_dialogue_words(&scene.text);
        adverb_count += tokens.iter().filter(|token| is_adverb(token)).count();

        // Cuantas veces sale cada palabra en la escena.
        let mut scene_counts: HashMap<&str, usize> = HashMap::new();
        for token in &tokens {
            *scene_counts.entry(token.as_str()).or_insert(0) += 1;
            *global_counts
                .entry(sin_tildes(token))
                .or_insert(0) += 1;
        }

        // Palabras que se repiten dentro de la misma escena.
        for (word, count) in &scene_counts {
            if *count >= MIN_WORD_REPEATS && !is_stop_word(word) {
                repeated_words.push(RepeatedWord {
                    word: word.to_lowercase(),
                    count: *count,
                    scene_id: scene.id.clone(),
                    scene_title: scene.title.clone(),
                });
            }
        }

        // Muletillas de la escena.
        for (filler, count) in count_fillers(&tokens) {
            let entry = filler_hits
                .entry(filler)
                .or_insert_with(|| (0usize, Vec::new()));
            entry.0 += count;

            if !entry.1.contains(&scene.id) {
                entry.1.push(scene.id.clone());
            }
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

                let original = tokens[start..start + size].join(" ");
                let hit = phrase_hits
                    .entry(clave)
                    .or_insert_with(|| PhraseHit {
                        count: 0,
                        original: original.clone(),
                        scenes: Vec::new(),
                    });
                hit.count += 1;

                if !hit.scenes.contains(&scene.title) {
                    hit.scenes.push(scene.title.clone());
                }
            }
        }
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
            scenes: hit.scenes,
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
        .map(|(word, (count, scenes))| FillerWord {
            word,
            count,
            scenes: scenes.len(),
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

        assert_eq!(tokens, vec!["El", "café", "está", "allí", "don't", "touch", "Sí"]);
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
        assert_eq!(de_pronto.unwrap().scenes, 2);
        assert_eq!(un_poco.unwrap().count, 2);
        assert_eq!(un_poco.unwrap().scenes, 1);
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
}
