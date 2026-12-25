use crate::{Code, Diagnostic, MAX_VISITS};
use serde::de::{self, DeserializeSeed, MapAccess, SeqAccess, Visitor};
use serde_json::{Map, Number, Value};

struct State {
    visits: usize,
    issue: Option<Diagnostic>,
}
struct Seed<'a> {
    state: &'a mut State,
    path: String,
    depth: usize,
}

impl<'de> DeserializeSeed<'de> for Seed<'_> {
    type Value = Value;
    fn deserialize<D: de::Deserializer<'de>>(self, decoder: D) -> Result<Value, D::Error> {
        self.state.visits += 1;
        let problem = if self.depth > 64 {
            Some((Code::DepthLimit, "JSON nesting exceeds 64 levels"))
        } else if self.state.visits > MAX_VISITS {
            Some((Code::VisitLimit, "JSON value budget exceeded"))
        } else { None };
        if let Some((code, message)) = problem {
            self.state.issue = Some(Diagnostic::new(code, &self.path, message));
            return Err(de::Error::custom(message));
        }
        decoder.deserialize_any(self)
    }
}

impl<'de> Visitor<'de> for Seed<'_> {
    type Value = Value;
    fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("bounded JSON without duplicate keys")
    }
    fn visit_bool<E: de::Error>(self, v: bool) -> Result<Value, E> { Ok(Value::Bool(v)) }
    fn visit_i64<E: de::Error>(self, v: i64) -> Result<Value, E> { Ok(v.into()) }
    fn visit_u64<E: de::Error>(self, v: u64) -> Result<Value, E> { Ok(v.into()) }
    fn visit_f64<E: de::Error>(self, v: f64) -> Result<Value, E> {
        Number::from_f64(v).map(Value::Number).ok_or_else(|| E::custom("non-finite number"))
    }
    fn visit_str<E: de::Error>(self, v: &str) -> Result<Value, E> { Ok(v.into()) }
    fn visit_string<E: de::Error>(self, v: String) -> Result<Value, E> { Ok(v.into()) }
    fn visit_unit<E: de::Error>(self) -> Result<Value, E> { Ok(Value::Null) }
    fn visit_none<E: de::Error>(self) -> Result<Value, E> { Ok(Value::Null) }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Value, A::Error> {
        let mut values = Vec::new();
        while let Some(value) = seq.next_element_seed(Seed {
            state: self.state, path: format!("{}/{}", self.path, values.len()), depth: self.depth + 1,
        })? { values.push(value); }
        Ok(Value::Array(values))
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Value, A::Error> {
        let mut values = Map::new();
        while let Some(key) = map.next_key::<String>()? {
            let path = format!("{}/{}", self.path, escape(&key));
            if values.contains_key(&key) {
                self.state.issue = Some(Diagnostic::new(Code::DuplicateKey, path, "duplicate object key"));
                return Err(de::Error::custom("duplicate object key"));
            }
            let value = map.next_value_seed(Seed { state: self.state, path, depth: self.depth + 1 })?;
            values.insert(key, value);
        }
        Ok(Value::Object(values))
    }
}

pub fn escape(key: &str) -> String { key.replace('~', "~0").replace('/', "~1") }

pub fn decode(bytes: &[u8], limit: usize) -> Result<Value, Diagnostic> {
    if bytes.len() > limit {
        return Err(Diagnostic::new(Code::SizeLimit, "", format!("document exceeds {limit} bytes")));
    }
    let mut state = State { visits: 0, issue: None };
    let mut decoder = serde_json::Deserializer::from_slice(bytes);
    let result = Seed { state: &mut state, path: String::new(), depth: 0 }.deserialize(&mut decoder)
        .and_then(|value| { decoder.end()?; Ok(value) });
    result.map_err(|error| {
        let mut issue = state.issue.unwrap_or_else(|| Diagnostic::new(Code::MalformedJson, "", error.to_string()));
        issue.line = Some(error.line());
        issue.column = Some(error.column());
        issue
    })
}
