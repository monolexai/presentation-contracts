use serde::{Deserialize, Serialize};
use std::path::Path;

pub const SCHEMA: &str = "monolex.packages-policy.v1";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Decision {
    pub id: String,
    pub issued_at: String,
    pub account: String,
    pub grants: Vec<String>,
    pub reason: String,
    pub signature: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "lowercase")]
pub enum Mode {
    Open,
    Enforced { decision: Decision },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Policy {
    pub schema: String,
    #[serde(flatten)]
    pub mode: Mode,
}

impl Default for Policy {
    fn default() -> Self {
        Policy { schema: SCHEMA.to_owned(), mode: Mode::Open }
    }
}

pub trait Verifier {
    fn verify(&self, decision: &Decision) -> Result<(), String>;
}

pub struct NoVerifier;

impl Verifier for NoVerifier {
    fn verify(&self, _decision: &Decision) -> Result<(), String> {
        Err("no account management verifier is configured".to_owned())
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Answer {
    Decision(Decision),
    Open { decision_id: String },
    Unavailable(String),
}

pub fn apply_answer(current: &Policy, answer: Answer, verifier: &dyn Verifier) -> (Policy, Option<String>) {
    match answer {
        Answer::Unavailable(reason) => (current.clone(), Some(format!("policy unchanged: {reason}"))),
        Answer::Open { .. } => (Policy::default(), None),
        Answer::Decision(decision) => match verifier.verify(&decision) {
            Ok(()) => (Policy { schema: SCHEMA.to_owned(), mode: Mode::Enforced { decision } }, None),
            Err(error) => (current.clone(), Some(format!("decision {} refused: {error}", decision.id))),
        },
    }
}

pub fn allows(policy: &Policy, entitlement: Option<&str>) -> Result<(), String> {
    match (&policy.mode, entitlement) {
        (Mode::Open, _) | (Mode::Enforced { .. }, None) => Ok(()),
        (Mode::Enforced { decision }, Some(id)) if decision.grants.iter().any(|grant| grant == id) => Ok(()),
        (Mode::Enforced { decision }, Some(_)) => Err(format!("restricted by account decision {} ({}) · {}", decision.id, decision.issued_at, decision.reason)),
    }
}

pub fn decode(bytes: &[u8]) -> Result<Policy, String> {
    let policy: Policy = serde_json::from_slice(bytes).map_err(|error| format!("policy.json: {error}"))?;
    if policy.schema != SCHEMA {
        return Err(format!("policy.json: schema {} is not {SCHEMA}", policy.schema));
    }
    Ok(policy)
}

pub fn load(path: &Path) -> (Policy, Option<String>) {
    match crate::store::read(path) {
        Ok(None) => (Policy::default(), None),
        Ok(Some(bytes)) => match decode(&bytes) {
            Ok(policy) => (policy, None),
            Err(error) => {
                let fallback = crate::store::read(&crate::store::last_good(path)).ok().flatten().and_then(|bytes| decode(&bytes).ok());
                (fallback.unwrap_or_default(), Some(error))
            }
        },
        Err(error) => (Policy::default(), Some(error)),
    }
}

pub fn save(path: &Path, policy: &Policy) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(policy).map_err(|error| error.to_string())?;
    crate::store::write(path, &bytes, |written| decode(written).is_ok())
}

