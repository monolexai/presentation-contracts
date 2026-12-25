use super::descriptor::UiPackageV2;
use super::host_api::{admit, Admission, HostOffer};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CandidateVerdict {
    Admissible(Admission),
    NoFacet,
    Undecodable(String),
}
impl CandidateVerdict {
    pub fn is_admissible(&self) -> bool {
        matches!(self, Self::Admissible(_))
    }
}

pub fn classify(descriptors: &[Option<&[u8]>], offer: &HostOffer) -> Vec<CandidateVerdict> {
    descriptors.iter().map(|bytes| match bytes {
        None => CandidateVerdict::NoFacet,
        Some(bytes) => match UiPackageV2::decode(bytes) {
            Err(error) => CandidateVerdict::Undecodable(error),
            Ok(package) => CandidateVerdict::Admissible(admit(&package, offer)),
        },
    }).collect()
}

pub fn rollback_targets(descriptors: &[Option<&[u8]>], offer: &HostOffer) -> Vec<usize> {
    classify(descriptors, offer).iter().enumerate()
        .filter(|(_, verdict)| verdict.is_admissible())
        .map(|(index, _)| index)
        .collect()
}
