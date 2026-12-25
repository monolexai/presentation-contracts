use crate::{navigation::Offer,resolve::RuntimeDefault,roles,Base,Color,ColorDepth,CompactPolicy,Context,Document,Layer,LayerKind};
use serde_json::{json,Value};

pub fn fixture_base()->Base {
    Base {theme_ref:"preset:rose-pine".into(),source:"fixture base".into(),revision:"base-1".into(),color_depth:ColorDepth::Auto,
        roles:roles::ROLES.iter().map(|role|(role.id.into(),Color::Rgb(0x112233))).collect(),
        runtimes:[("dsh".into(),RuntimeDefault {foreground:Color::Ansi(231),background:Color::Ansi(61)})].into(),
        groups:vec![Some("shell".into()),Some("leashed".into())],compact:CompactPolicy::Recent,
        offers:vec![Offer {key:"system:shell".into(),group:Some("shell".into()),rank:0},
            Offer {key:"runtime:dsh".into(),group:Some("leashed".into()),rank:600},
            Offer {key:"runtime:claude".into(),group:Some("leashed".into()),rank:100}],
    }
}

pub fn portable_fixtures()->Value {
    let mut corpus:Value=serde_json::from_str(include_str!("../tests/fixtures/presentation-v1.json")).expect("committed fixture JSON");
    let cases=corpus["cases"].as_array_mut().expect("fixture cases");
    let extras=[
        ("exact-scope-null-resets-global",json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#abcdef"},"byTheme":{"preset:rose-pine":{"roles":{"ui.accent":null}}}}})),
        ("scope-null-resets-every-global-color",json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#abcdef"},"runtimeColors":{"dsh":{"foreground":"#000000"}},"byTheme":{"preset:rose-pine":null}}})),
        ("alias-cycle-is-rejected",json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":{"ref":"state.complete"},"state.complete":{"ref":"ui.accent"}}}})),
        ("missing-alias-target-is-rejected",json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":{"ref":"missing.role"}}}})),
        ("auto-background-is-rejected",json!({"schema":crate::SCHEMA,"appearance":{"runtimeColors":{"dsh":{"background":"auto"}}}})),
        ("duplicate-groups-are-rejected",json!({"schema":crate::SCHEMA,"navigation":{"new":{"groups":["shell","shell"]}}})),
        ("unknown-groups-are-dormant",json!({"schema":crate::SCHEMA,"navigation":{"new":{"groups":["leashed","future","shell"],"compact":"configured","ranks":{"runtime:dsh":0,"runtime:claude":0}}}})),
        ("literal-low-contrast-is-retained",json!({"schema":crate::SCHEMA,"appearance":{"runtimeColors":{"dsh":{"foreground":"#777777","background":"#777777"}}}})),
        ("qualified-unicode-theme-is-valid",json!({"schema":crate::SCHEMA,"appearance":{"theme":"user:차분한밤"}})),
        ("rgb-case-is-canonical",json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#ABCDEF"},"runtimeColors":{"dsh":{"foreground":"#FFEEDD","background":"#0011AA"}}}})),
        ("deep-semantic-reference-chain",json!({"schema":crate::SCHEMA,"appearance":{"roles":{"state.complete":{"ref":"code.keyword"},"code.keyword":{"ref":"code.type"},"code.type":{"ref":"ui.accent"},"ui.accent":"#88c0d0"}}})),
    ];
    cases.extend(extras.into_iter().map(|(name,document)|json!({"name":name,"document":document})));
    for case in cases.iter_mut() {
        let bytes=serde_json::to_vec(&case["document"]).expect("fixture document serializes");
        let result=Document::decode(&bytes).and_then(|document|crate::resolve(&fixture_base(),&[Layer {
            kind:LayerKind::User,source:"user fixture".into(),revision:"user-1".into(),document,
        }],&Context::default()));
        match result {
            Ok(snapshot)=>case["expected"]=serde_json::to_value(snapshot).expect("snapshot serializes"),
            Err(error)=>case["expectedError"]=serde_json::to_value(error.code).expect("diagnostic code serializes"),
        }
    }
    for (name,documents) in [
        ("legacy-user-preview-precedence",vec![
            json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#ff0000","state.complete":"#ff0000"}}}),
            json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#00ff00"},"byTheme":{"preset:rose-pine":{"roles":{"state.complete":{"ref":"ui.accent"}}}}}}),
            json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#0000ff"}}}),
        ]),
        ("preview-scope-reset-uses-computed-base",vec![
            json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#ff0000"}}}),
            json!({"schema":crate::SCHEMA,"appearance":{"roles":{"ui.accent":"#00ff00"}}}),
            json!({"schema":crate::SCHEMA,"appearance":{"byTheme":{"preset:rose-pine":null}}}),
        ]),
    ] {
        let kinds=[LayerKind::Legacy,LayerKind::User,LayerKind::Preview];
        let layers:Vec<_>=documents.iter().enumerate().map(|(index,document)|Layer {
            kind:kinds[index],source:format!("layer-{index}"),revision:format!("revision-{index}"),
            document:Document::decode(&serde_json::to_vec(document).unwrap()).unwrap(),
        }).collect();
        let expected=crate::resolve(&fixture_base(),&layers,&Context::default()).expect("layer fixture resolves");
        let input:Vec<_>=layers.iter().zip(documents).map(|(layer,document)|json!({"kind":layer.kind,"source":layer.source,"revision":layer.revision,"document":document})).collect();
        cases.push(json!({"name":name,"layers":input,"expected":expected}));
    }
    corpus["base"]=serde_json::to_value(fixture_base()).expect("base serializes");
    corpus["context"]=serde_json::to_value(Context::default()).expect("context serializes");
    corpus
}

pub fn document()->Value {
    let bases:Vec<_>=lib_theme::surface::catalogue().iter().map(|theme|json!({
        "themeRef":format!("preset:{}",theme.id),"roles":roles::surface_defaults(theme),
        "foreground":Color::Rgb(theme.roles.text),"background":Color::Rgb(theme.background),
        "palette":theme.ansi.iter().map(|rgb|Color::Rgb(*rgb)).collect::<Vec<_>>()
    })).collect();
    json!({"schema":"monolex.presentation-web.v1","contract":roles::contract(),"documentSchema":crate::schema::document_schema(),
        "bases":bases,"fixtures":portable_fixtures()})
}

pub fn json()->String {
    let mut text=serde_json::to_string_pretty(&document()).expect("presentation export serializes");text.push('\n');text
}

