var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};

var require_ucs2length = __commonJS({
  "node_modules/ajv/dist/runtime/ucs2length.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    function ucs2length(str) {
      const len = str.length;
      let length = 0;
      let pos = 0;
      let value;
      while (pos < len) {
        length++;
        value = str.charCodeAt(pos++);
        if (value >= 55296 && value <= 56319 && pos < len) {
          value = str.charCodeAt(pos);
          if ((value & 64512) === 56320)
            pos++;
        }
      }
      return length;
    }
    exports.default = ucs2length;
    ucs2length.code = 'require("ajv/dist/runtime/ucs2length").default';
  }
});

var require_fast_deep_equal = __commonJS({
  "node_modules/fast-deep-equal/index.js"(exports, module) {
    "use strict";
    module.exports = function equal(a, b) {
      if (a === b) return true;
      if (a && b && typeof a == "object" && typeof b == "object") {
        if (a.constructor !== b.constructor) return false;
        var length, i, keys;
        if (Array.isArray(a)) {
          length = a.length;
          if (length != b.length) return false;
          for (i = length; i-- !== 0; )
            if (!equal(a[i], b[i])) return false;
          return true;
        }
        if (a.constructor === RegExp) return a.source === b.source && a.flags === b.flags;
        if (a.valueOf !== Object.prototype.valueOf) return a.valueOf() === b.valueOf();
        if (a.toString !== Object.prototype.toString) return a.toString() === b.toString();
        keys = Object.keys(a);
        length = keys.length;
        if (length !== Object.keys(b).length) return false;
        for (i = length; i-- !== 0; )
          if (!Object.prototype.hasOwnProperty.call(b, keys[i])) return false;
        for (i = length; i-- !== 0; ) {
          var key = keys[i];
          if (!equal(a[key], b[key])) return false;
        }
        return true;
      }
      return a !== a && b !== b;
    };
  }
});

var require_equal = __commonJS({
  "node_modules/ajv/dist/runtime/equal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var equal = require_fast_deep_equal();
    equal.code = 'require("ajv/dist/runtime/equal").default';
    exports.default = equal;
  }
});

var validate = validate21;
var presentation_validator_default = validate21;
var func0 = Object.prototype.hasOwnProperty;
var func48 = require_ucs2length().default;
var pattern0 = new RegExp("^[^:/\\\\\\p{Cc}]+:[^:/\\\\\\p{Cc}]+$(?![\\s\\S])", "u");
function validate23(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  const _errs2 = errors;
  const _errs3 = errors;
  if (!(data === "." || data === ".." || data === "builtin:." || data === "builtin:.." || data === "preset:." || data === "preset:.." || data === "user:." || data === "user:..")) {
    const err0 = {};
    if (vErrors === null) {
      vErrors = [err0];
    } else {
      vErrors.push(err0);
    }
    errors++;
  }
  var valid0 = _errs3 === errors;
  if (valid0) {
    const err1 = { instancePath, schemaPath: "#/not", keyword: "not", params: {}, message: "must NOT be valid" };
    if (vErrors === null) {
      vErrors = [err1];
    } else {
      vErrors.push(err1);
    }
    errors++;
  } else {
    errors = _errs2;
    if (vErrors !== null) {
      if (_errs2) {
        vErrors.length = _errs2;
      } else {
        vErrors = null;
      }
    }
  }
  if (typeof data === "string") {
    if (func48(data) > 513) {
      const err2 = { instancePath, schemaPath: "#/maxLength", keyword: "maxLength", params: { limit: 513 }, message: "must NOT have more than 513 characters" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (func48(data) < 1) {
      const err3 = { instancePath, schemaPath: "#/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (!pattern0.test(data)) {
      const err4 = { instancePath, schemaPath: "#/pattern", keyword: "pattern", params: { pattern: "^[^:/\\\\\\p{Cc}]+:[^:/\\\\\\p{Cc}]+$(?![\\s\\S])" }, message: 'must match pattern "^[^:/\\\\\\p{Cc}]+:[^:/\\\\\\p{Cc}]+$(?![\\s\\S])"' };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
  } else {
    const err5 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "string" }, message: "must be string" };
    if (vErrors === null) {
      vErrors = [err5];
    } else {
      vErrors.push(err5);
    }
    errors++;
  }
  validate23.errors = vErrors;
  return errors === 0;
}
var pattern1 = new RegExp("^#[0-9a-fA-F]{6}$", "u");
function validate27(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  const _errs0 = errors;
  let valid0 = false;
  const _errs1 = errors;
  if (typeof data === "string") {
    if (func48(data) > 7) {
      const err0 = { instancePath, schemaPath: "#/anyOf/0/maxLength", keyword: "maxLength", params: { limit: 7 }, message: "must NOT have more than 7 characters" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (func48(data) < 7) {
      const err1 = { instancePath, schemaPath: "#/anyOf/0/minLength", keyword: "minLength", params: { limit: 7 }, message: "must NOT have fewer than 7 characters" };
      if (vErrors === null) {
        vErrors = [err1];
      } else {
        vErrors.push(err1);
      }
      errors++;
    }
    if (!pattern1.test(data)) {
      const err2 = { instancePath, schemaPath: "#/anyOf/0/pattern", keyword: "pattern", params: { pattern: "^#[0-9a-fA-F]{6}$" }, message: 'must match pattern "^#[0-9a-fA-F]{6}$"' };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
  } else {
    const err3 = { instancePath, schemaPath: "#/anyOf/0/type", keyword: "type", params: { type: "string" }, message: "must be string" };
    if (vErrors === null) {
      vErrors = [err3];
    } else {
      vErrors.push(err3);
    }
    errors++;
  }
  var _valid0 = _errs1 === errors;
  valid0 = valid0 || _valid0;
  if (!valid0) {
    const _errs3 = errors;
    if ("terminal" !== data) {
      const err4 = { instancePath, schemaPath: "#/anyOf/1/const", keyword: "const", params: { allowedValue: "terminal" }, message: "must be equal to constant" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    var _valid0 = _errs3 === errors;
    valid0 = valid0 || _valid0;
    if (!valid0) {
      const _errs4 = errors;
      if (data && typeof data == "object" && !Array.isArray(data)) {
        if (data.ansi === void 0 || !func0.call(data, "ansi")) {
          const err5 = { instancePath, schemaPath: "#/anyOf/2/required", keyword: "required", params: { missingProperty: "ansi" }, message: "must have required property 'ansi'" };
          if (vErrors === null) {
            vErrors = [err5];
          } else {
            vErrors.push(err5);
          }
          errors++;
        }
        if (data.ansi !== void 0 && func0.call(data, "ansi")) {
          let data0 = data.ansi;
          if (!(typeof data0 == "number" && (!(data0 % 1) && !isNaN(data0)) && isFinite(data0))) {
            const err6 = { instancePath: instancePath + "/ansi", schemaPath: "#/anyOf/2/properties/ansi/type", keyword: "type", params: { type: "integer" }, message: "must be integer" };
            if (vErrors === null) {
              vErrors = [err6];
            } else {
              vErrors.push(err6);
            }
            errors++;
          }
          if (typeof data0 == "number" && isFinite(data0)) {
            if (data0 > 255 || isNaN(data0)) {
              const err7 = { instancePath: instancePath + "/ansi", schemaPath: "#/anyOf/2/properties/ansi/maximum", keyword: "maximum", params: { comparison: "<=", limit: 255 }, message: "must be <= 255" };
              if (vErrors === null) {
                vErrors = [err7];
              } else {
                vErrors.push(err7);
              }
              errors++;
            }
            if (data0 < 0 || isNaN(data0)) {
              const err8 = { instancePath: instancePath + "/ansi", schemaPath: "#/anyOf/2/properties/ansi/minimum", keyword: "minimum", params: { comparison: ">=", limit: 0 }, message: "must be >= 0" };
              if (vErrors === null) {
                vErrors = [err8];
              } else {
                vErrors.push(err8);
              }
              errors++;
            }
          }
        }
      } else {
        const err9 = { instancePath, schemaPath: "#/anyOf/2/type", keyword: "type", params: { type: "object" }, message: "must be object" };
        if (vErrors === null) {
          vErrors = [err9];
        } else {
          vErrors.push(err9);
        }
        errors++;
      }
      var _valid0 = _errs4 === errors;
      valid0 = valid0 || _valid0;
      if (!valid0) {
        const _errs8 = errors;
        if (data && typeof data == "object" && !Array.isArray(data)) {
          if (data.ref === void 0 || !func0.call(data, "ref")) {
            const err10 = { instancePath, schemaPath: "#/anyOf/3/required", keyword: "required", params: { missingProperty: "ref" }, message: "must have required property 'ref'" };
            if (vErrors === null) {
              vErrors = [err10];
            } else {
              vErrors.push(err10);
            }
            errors++;
          }
          if (data.ref !== void 0 && func0.call(data, "ref")) {
            let data1 = data.ref;
            if (typeof data1 === "string") {
              if (func48(data1) < 1) {
                const err11 = { instancePath: instancePath + "/ref", schemaPath: "#/anyOf/3/properties/ref/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
                if (vErrors === null) {
                  vErrors = [err11];
                } else {
                  vErrors.push(err11);
                }
                errors++;
              }
            } else {
              const err12 = { instancePath: instancePath + "/ref", schemaPath: "#/anyOf/3/properties/ref/type", keyword: "type", params: { type: "string" }, message: "must be string" };
              if (vErrors === null) {
                vErrors = [err12];
              } else {
                vErrors.push(err12);
              }
              errors++;
            }
          }
        } else {
          const err13 = { instancePath, schemaPath: "#/anyOf/3/type", keyword: "type", params: { type: "object" }, message: "must be object" };
          if (vErrors === null) {
            vErrors = [err13];
          } else {
            vErrors.push(err13);
          }
          errors++;
        }
        var _valid0 = _errs8 === errors;
        valid0 = valid0 || _valid0;
      }
    }
  }
  if (!valid0) {
    const err14 = { instancePath, schemaPath: "#/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
    if (vErrors === null) {
      vErrors = [err14];
    } else {
      vErrors.push(err14);
    }
    errors++;
  } else {
    errors = _errs0;
    if (vErrors !== null) {
      if (_errs0) {
        vErrors.length = _errs0;
      } else {
        vErrors = null;
      }
    }
  }
  validate27.errors = vErrors;
  return errors === 0;
}
function validate26(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data["code.attribute"] !== void 0 && func0.call(data, "code.attribute")) {
      let data0 = data["code.attribute"];
      const _errs2 = errors;
      let valid1 = false;
      const _errs3 = errors;
      if (!validate27(data0, { instancePath: instancePath + "/code.attribute", parentData: data, parentDataProperty: "code.attribute", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid0 = _errs3 === errors;
      valid1 = valid1 || _valid0;
      if (!valid1) {
        const _errs4 = errors;
        if (data0 !== null) {
          const err0 = { instancePath: instancePath + "/code.attribute", schemaPath: "#/properties/code.attribute/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err0];
          } else {
            vErrors.push(err0);
          }
          errors++;
        }
        var _valid0 = _errs4 === errors;
        valid1 = valid1 || _valid0;
      }
      if (!valid1) {
        const err1 = { instancePath: instancePath + "/code.attribute", schemaPath: "#/properties/code.attribute/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err1];
        } else {
          vErrors.push(err1);
        }
        errors++;
      } else {
        errors = _errs2;
        if (vErrors !== null) {
          if (_errs2) {
            vErrors.length = _errs2;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.background"] !== void 0 && func0.call(data, "code.background")) {
      let data1 = data["code.background"];
      const _errs7 = errors;
      let valid2 = false;
      const _errs8 = errors;
      if (!validate27(data1, { instancePath: instancePath + "/code.background", parentData: data, parentDataProperty: "code.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid1 = _errs8 === errors;
      valid2 = valid2 || _valid1;
      if (!valid2) {
        const _errs9 = errors;
        if (data1 !== null) {
          const err2 = { instancePath: instancePath + "/code.background", schemaPath: "#/properties/code.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err2];
          } else {
            vErrors.push(err2);
          }
          errors++;
        }
        var _valid1 = _errs9 === errors;
        valid2 = valid2 || _valid1;
      }
      if (!valid2) {
        const err3 = { instancePath: instancePath + "/code.background", schemaPath: "#/properties/code.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      } else {
        errors = _errs7;
        if (vErrors !== null) {
          if (_errs7) {
            vErrors.length = _errs7;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.comment"] !== void 0 && func0.call(data, "code.comment")) {
      let data2 = data["code.comment"];
      const _errs12 = errors;
      let valid3 = false;
      const _errs13 = errors;
      if (!validate27(data2, { instancePath: instancePath + "/code.comment", parentData: data, parentDataProperty: "code.comment", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid2 = _errs13 === errors;
      valid3 = valid3 || _valid2;
      if (!valid3) {
        const _errs14 = errors;
        if (data2 !== null) {
          const err4 = { instancePath: instancePath + "/code.comment", schemaPath: "#/properties/code.comment/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err4];
          } else {
            vErrors.push(err4);
          }
          errors++;
        }
        var _valid2 = _errs14 === errors;
        valid3 = valid3 || _valid2;
      }
      if (!valid3) {
        const err5 = { instancePath: instancePath + "/code.comment", schemaPath: "#/properties/code.comment/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      } else {
        errors = _errs12;
        if (vErrors !== null) {
          if (_errs12) {
            vErrors.length = _errs12;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.diff.add.background"] !== void 0 && func0.call(data, "code.diff.add.background")) {
      let data3 = data["code.diff.add.background"];
      const _errs17 = errors;
      let valid4 = false;
      const _errs18 = errors;
      if (!validate27(data3, { instancePath: instancePath + "/code.diff.add.background", parentData: data, parentDataProperty: "code.diff.add.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid3 = _errs18 === errors;
      valid4 = valid4 || _valid3;
      if (!valid4) {
        const _errs19 = errors;
        if (data3 !== null) {
          const err6 = { instancePath: instancePath + "/code.diff.add.background", schemaPath: "#/properties/code.diff.add.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err6];
          } else {
            vErrors.push(err6);
          }
          errors++;
        }
        var _valid3 = _errs19 === errors;
        valid4 = valid4 || _valid3;
      }
      if (!valid4) {
        const err7 = { instancePath: instancePath + "/code.diff.add.background", schemaPath: "#/properties/code.diff.add.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err7];
        } else {
          vErrors.push(err7);
        }
        errors++;
      } else {
        errors = _errs17;
        if (vErrors !== null) {
          if (_errs17) {
            vErrors.length = _errs17;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.diff.add.word.background"] !== void 0 && func0.call(data, "code.diff.add.word.background")) {
      let data4 = data["code.diff.add.word.background"];
      const _errs22 = errors;
      let valid5 = false;
      const _errs23 = errors;
      if (!validate27(data4, { instancePath: instancePath + "/code.diff.add.word.background", parentData: data, parentDataProperty: "code.diff.add.word.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid4 = _errs23 === errors;
      valid5 = valid5 || _valid4;
      if (!valid5) {
        const _errs24 = errors;
        if (data4 !== null) {
          const err8 = { instancePath: instancePath + "/code.diff.add.word.background", schemaPath: "#/properties/code.diff.add.word.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err8];
          } else {
            vErrors.push(err8);
          }
          errors++;
        }
        var _valid4 = _errs24 === errors;
        valid5 = valid5 || _valid4;
      }
      if (!valid5) {
        const err9 = { instancePath: instancePath + "/code.diff.add.word.background", schemaPath: "#/properties/code.diff.add.word.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err9];
        } else {
          vErrors.push(err9);
        }
        errors++;
      } else {
        errors = _errs22;
        if (vErrors !== null) {
          if (_errs22) {
            vErrors.length = _errs22;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.diff.remove.background"] !== void 0 && func0.call(data, "code.diff.remove.background")) {
      let data5 = data["code.diff.remove.background"];
      const _errs27 = errors;
      let valid6 = false;
      const _errs28 = errors;
      if (!validate27(data5, { instancePath: instancePath + "/code.diff.remove.background", parentData: data, parentDataProperty: "code.diff.remove.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid5 = _errs28 === errors;
      valid6 = valid6 || _valid5;
      if (!valid6) {
        const _errs29 = errors;
        if (data5 !== null) {
          const err10 = { instancePath: instancePath + "/code.diff.remove.background", schemaPath: "#/properties/code.diff.remove.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err10];
          } else {
            vErrors.push(err10);
          }
          errors++;
        }
        var _valid5 = _errs29 === errors;
        valid6 = valid6 || _valid5;
      }
      if (!valid6) {
        const err11 = { instancePath: instancePath + "/code.diff.remove.background", schemaPath: "#/properties/code.diff.remove.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err11];
        } else {
          vErrors.push(err11);
        }
        errors++;
      } else {
        errors = _errs27;
        if (vErrors !== null) {
          if (_errs27) {
            vErrors.length = _errs27;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.diff.remove.text"] !== void 0 && func0.call(data, "code.diff.remove.text")) {
      let data6 = data["code.diff.remove.text"];
      const _errs32 = errors;
      let valid7 = false;
      const _errs33 = errors;
      if (!validate27(data6, { instancePath: instancePath + "/code.diff.remove.text", parentData: data, parentDataProperty: "code.diff.remove.text", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid6 = _errs33 === errors;
      valid7 = valid7 || _valid6;
      if (!valid7) {
        const _errs34 = errors;
        if (data6 !== null) {
          const err12 = { instancePath: instancePath + "/code.diff.remove.text", schemaPath: "#/properties/code.diff.remove.text/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err12];
          } else {
            vErrors.push(err12);
          }
          errors++;
        }
        var _valid6 = _errs34 === errors;
        valid7 = valid7 || _valid6;
      }
      if (!valid7) {
        const err13 = { instancePath: instancePath + "/code.diff.remove.text", schemaPath: "#/properties/code.diff.remove.text/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err13];
        } else {
          vErrors.push(err13);
        }
        errors++;
      } else {
        errors = _errs32;
        if (vErrors !== null) {
          if (_errs32) {
            vErrors.length = _errs32;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.diff.remove.word.background"] !== void 0 && func0.call(data, "code.diff.remove.word.background")) {
      let data7 = data["code.diff.remove.word.background"];
      const _errs37 = errors;
      let valid8 = false;
      const _errs38 = errors;
      if (!validate27(data7, { instancePath: instancePath + "/code.diff.remove.word.background", parentData: data, parentDataProperty: "code.diff.remove.word.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid7 = _errs38 === errors;
      valid8 = valid8 || _valid7;
      if (!valid8) {
        const _errs39 = errors;
        if (data7 !== null) {
          const err14 = { instancePath: instancePath + "/code.diff.remove.word.background", schemaPath: "#/properties/code.diff.remove.word.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err14];
          } else {
            vErrors.push(err14);
          }
          errors++;
        }
        var _valid7 = _errs39 === errors;
        valid8 = valid8 || _valid7;
      }
      if (!valid8) {
        const err15 = { instancePath: instancePath + "/code.diff.remove.word.background", schemaPath: "#/properties/code.diff.remove.word.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err15];
        } else {
          vErrors.push(err15);
        }
        errors++;
      } else {
        errors = _errs37;
        if (vErrors !== null) {
          if (_errs37) {
            vErrors.length = _errs37;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.function"] !== void 0 && func0.call(data, "code.function")) {
      let data8 = data["code.function"];
      const _errs42 = errors;
      let valid9 = false;
      const _errs43 = errors;
      if (!validate27(data8, { instancePath: instancePath + "/code.function", parentData: data, parentDataProperty: "code.function", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid8 = _errs43 === errors;
      valid9 = valid9 || _valid8;
      if (!valid9) {
        const _errs44 = errors;
        if (data8 !== null) {
          const err16 = { instancePath: instancePath + "/code.function", schemaPath: "#/properties/code.function/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err16];
          } else {
            vErrors.push(err16);
          }
          errors++;
        }
        var _valid8 = _errs44 === errors;
        valid9 = valid9 || _valid8;
      }
      if (!valid9) {
        const err17 = { instancePath: instancePath + "/code.function", schemaPath: "#/properties/code.function/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err17];
        } else {
          vErrors.push(err17);
        }
        errors++;
      } else {
        errors = _errs42;
        if (vErrors !== null) {
          if (_errs42) {
            vErrors.length = _errs42;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.keyword"] !== void 0 && func0.call(data, "code.keyword")) {
      let data9 = data["code.keyword"];
      const _errs47 = errors;
      let valid10 = false;
      const _errs48 = errors;
      if (!validate27(data9, { instancePath: instancePath + "/code.keyword", parentData: data, parentDataProperty: "code.keyword", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid9 = _errs48 === errors;
      valid10 = valid10 || _valid9;
      if (!valid10) {
        const _errs49 = errors;
        if (data9 !== null) {
          const err18 = { instancePath: instancePath + "/code.keyword", schemaPath: "#/properties/code.keyword/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err18];
          } else {
            vErrors.push(err18);
          }
          errors++;
        }
        var _valid9 = _errs49 === errors;
        valid10 = valid10 || _valid9;
      }
      if (!valid10) {
        const err19 = { instancePath: instancePath + "/code.keyword", schemaPath: "#/properties/code.keyword/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err19];
        } else {
          vErrors.push(err19);
        }
        errors++;
      } else {
        errors = _errs47;
        if (vErrors !== null) {
          if (_errs47) {
            vErrors.length = _errs47;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.number"] !== void 0 && func0.call(data, "code.number")) {
      let data10 = data["code.number"];
      const _errs52 = errors;
      let valid11 = false;
      const _errs53 = errors;
      if (!validate27(data10, { instancePath: instancePath + "/code.number", parentData: data, parentDataProperty: "code.number", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid10 = _errs53 === errors;
      valid11 = valid11 || _valid10;
      if (!valid11) {
        const _errs54 = errors;
        if (data10 !== null) {
          const err20 = { instancePath: instancePath + "/code.number", schemaPath: "#/properties/code.number/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err20];
          } else {
            vErrors.push(err20);
          }
          errors++;
        }
        var _valid10 = _errs54 === errors;
        valid11 = valid11 || _valid10;
      }
      if (!valid11) {
        const err21 = { instancePath: instancePath + "/code.number", schemaPath: "#/properties/code.number/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err21];
        } else {
          vErrors.push(err21);
        }
        errors++;
      } else {
        errors = _errs52;
        if (vErrors !== null) {
          if (_errs52) {
            vErrors.length = _errs52;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.punctuation"] !== void 0 && func0.call(data, "code.punctuation")) {
      let data11 = data["code.punctuation"];
      const _errs57 = errors;
      let valid12 = false;
      const _errs58 = errors;
      if (!validate27(data11, { instancePath: instancePath + "/code.punctuation", parentData: data, parentDataProperty: "code.punctuation", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid11 = _errs58 === errors;
      valid12 = valid12 || _valid11;
      if (!valid12) {
        const _errs59 = errors;
        if (data11 !== null) {
          const err22 = { instancePath: instancePath + "/code.punctuation", schemaPath: "#/properties/code.punctuation/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err22];
          } else {
            vErrors.push(err22);
          }
          errors++;
        }
        var _valid11 = _errs59 === errors;
        valid12 = valid12 || _valid11;
      }
      if (!valid12) {
        const err23 = { instancePath: instancePath + "/code.punctuation", schemaPath: "#/properties/code.punctuation/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err23];
        } else {
          vErrors.push(err23);
        }
        errors++;
      } else {
        errors = _errs57;
        if (vErrors !== null) {
          if (_errs57) {
            vErrors.length = _errs57;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.string"] !== void 0 && func0.call(data, "code.string")) {
      let data12 = data["code.string"];
      const _errs62 = errors;
      let valid13 = false;
      const _errs63 = errors;
      if (!validate27(data12, { instancePath: instancePath + "/code.string", parentData: data, parentDataProperty: "code.string", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid12 = _errs63 === errors;
      valid13 = valid13 || _valid12;
      if (!valid13) {
        const _errs64 = errors;
        if (data12 !== null) {
          const err24 = { instancePath: instancePath + "/code.string", schemaPath: "#/properties/code.string/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err24];
          } else {
            vErrors.push(err24);
          }
          errors++;
        }
        var _valid12 = _errs64 === errors;
        valid13 = valid13 || _valid12;
      }
      if (!valid13) {
        const err25 = { instancePath: instancePath + "/code.string", schemaPath: "#/properties/code.string/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err25];
        } else {
          vErrors.push(err25);
        }
        errors++;
      } else {
        errors = _errs62;
        if (vErrors !== null) {
          if (_errs62) {
            vErrors.length = _errs62;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["code.type"] !== void 0 && func0.call(data, "code.type")) {
      let data13 = data["code.type"];
      const _errs67 = errors;
      let valid14 = false;
      const _errs68 = errors;
      if (!validate27(data13, { instancePath: instancePath + "/code.type", parentData: data, parentDataProperty: "code.type", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid13 = _errs68 === errors;
      valid14 = valid14 || _valid13;
      if (!valid14) {
        const _errs69 = errors;
        if (data13 !== null) {
          const err26 = { instancePath: instancePath + "/code.type", schemaPath: "#/properties/code.type/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err26];
          } else {
            vErrors.push(err26);
          }
          errors++;
        }
        var _valid13 = _errs69 === errors;
        valid14 = valid14 || _valid13;
      }
      if (!valid14) {
        const err27 = { instancePath: instancePath + "/code.type", schemaPath: "#/properties/code.type/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err27];
        } else {
          vErrors.push(err27);
        }
        errors++;
      } else {
        errors = _errs67;
        if (vErrors !== null) {
          if (_errs67) {
            vErrors.length = _errs67;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.background"] !== void 0 && func0.call(data, "composer.background")) {
      let data14 = data["composer.background"];
      const _errs72 = errors;
      let valid15 = false;
      const _errs73 = errors;
      if (!validate27(data14, { instancePath: instancePath + "/composer.background", parentData: data, parentDataProperty: "composer.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid14 = _errs73 === errors;
      valid15 = valid15 || _valid14;
      if (!valid15) {
        const _errs74 = errors;
        if (data14 !== null) {
          const err28 = { instancePath: instancePath + "/composer.background", schemaPath: "#/properties/composer.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err28];
          } else {
            vErrors.push(err28);
          }
          errors++;
        }
        var _valid14 = _errs74 === errors;
        valid15 = valid15 || _valid14;
      }
      if (!valid15) {
        const err29 = { instancePath: instancePath + "/composer.background", schemaPath: "#/properties/composer.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err29];
        } else {
          vErrors.push(err29);
        }
        errors++;
      } else {
        errors = _errs72;
        if (vErrors !== null) {
          if (_errs72) {
            vErrors.length = _errs72;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.bash"] !== void 0 && func0.call(data, "composer.border.bash")) {
      let data15 = data["composer.border.bash"];
      const _errs77 = errors;
      let valid16 = false;
      const _errs78 = errors;
      if (!validate27(data15, { instancePath: instancePath + "/composer.border.bash", parentData: data, parentDataProperty: "composer.border.bash", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid15 = _errs78 === errors;
      valid16 = valid16 || _valid15;
      if (!valid16) {
        const _errs79 = errors;
        if (data15 !== null) {
          const err30 = { instancePath: instancePath + "/composer.border.bash", schemaPath: "#/properties/composer.border.bash/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err30];
          } else {
            vErrors.push(err30);
          }
          errors++;
        }
        var _valid15 = _errs79 === errors;
        valid16 = valid16 || _valid15;
      }
      if (!valid16) {
        const err31 = { instancePath: instancePath + "/composer.border.bash", schemaPath: "#/properties/composer.border.bash/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err31];
        } else {
          vErrors.push(err31);
        }
        errors++;
      } else {
        errors = _errs77;
        if (vErrors !== null) {
          if (_errs77) {
            vErrors.length = _errs77;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.high"] !== void 0 && func0.call(data, "composer.border.high")) {
      let data16 = data["composer.border.high"];
      const _errs82 = errors;
      let valid17 = false;
      const _errs83 = errors;
      if (!validate27(data16, { instancePath: instancePath + "/composer.border.high", parentData: data, parentDataProperty: "composer.border.high", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid16 = _errs83 === errors;
      valid17 = valid17 || _valid16;
      if (!valid17) {
        const _errs84 = errors;
        if (data16 !== null) {
          const err32 = { instancePath: instancePath + "/composer.border.high", schemaPath: "#/properties/composer.border.high/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err32];
          } else {
            vErrors.push(err32);
          }
          errors++;
        }
        var _valid16 = _errs84 === errors;
        valid17 = valid17 || _valid16;
      }
      if (!valid17) {
        const err33 = { instancePath: instancePath + "/composer.border.high", schemaPath: "#/properties/composer.border.high/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err33];
        } else {
          vErrors.push(err33);
        }
        errors++;
      } else {
        errors = _errs82;
        if (vErrors !== null) {
          if (_errs82) {
            vErrors.length = _errs82;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.low"] !== void 0 && func0.call(data, "composer.border.low")) {
      let data17 = data["composer.border.low"];
      const _errs87 = errors;
      let valid18 = false;
      const _errs88 = errors;
      if (!validate27(data17, { instancePath: instancePath + "/composer.border.low", parentData: data, parentDataProperty: "composer.border.low", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid17 = _errs88 === errors;
      valid18 = valid18 || _valid17;
      if (!valid18) {
        const _errs89 = errors;
        if (data17 !== null) {
          const err34 = { instancePath: instancePath + "/composer.border.low", schemaPath: "#/properties/composer.border.low/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err34];
          } else {
            vErrors.push(err34);
          }
          errors++;
        }
        var _valid17 = _errs89 === errors;
        valid18 = valid18 || _valid17;
      }
      if (!valid18) {
        const err35 = { instancePath: instancePath + "/composer.border.low", schemaPath: "#/properties/composer.border.low/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err35];
        } else {
          vErrors.push(err35);
        }
        errors++;
      } else {
        errors = _errs87;
        if (vErrors !== null) {
          if (_errs87) {
            vErrors.length = _errs87;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.max"] !== void 0 && func0.call(data, "composer.border.max")) {
      let data18 = data["composer.border.max"];
      const _errs92 = errors;
      let valid19 = false;
      const _errs93 = errors;
      if (!validate27(data18, { instancePath: instancePath + "/composer.border.max", parentData: data, parentDataProperty: "composer.border.max", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid18 = _errs93 === errors;
      valid19 = valid19 || _valid18;
      if (!valid19) {
        const _errs94 = errors;
        if (data18 !== null) {
          const err36 = { instancePath: instancePath + "/composer.border.max", schemaPath: "#/properties/composer.border.max/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err36];
          } else {
            vErrors.push(err36);
          }
          errors++;
        }
        var _valid18 = _errs94 === errors;
        valid19 = valid19 || _valid18;
      }
      if (!valid19) {
        const err37 = { instancePath: instancePath + "/composer.border.max", schemaPath: "#/properties/composer.border.max/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err37];
        } else {
          vErrors.push(err37);
        }
        errors++;
      } else {
        errors = _errs92;
        if (vErrors !== null) {
          if (_errs92) {
            vErrors.length = _errs92;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.medium"] !== void 0 && func0.call(data, "composer.border.medium")) {
      let data19 = data["composer.border.medium"];
      const _errs97 = errors;
      let valid20 = false;
      const _errs98 = errors;
      if (!validate27(data19, { instancePath: instancePath + "/composer.border.medium", parentData: data, parentDataProperty: "composer.border.medium", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid19 = _errs98 === errors;
      valid20 = valid20 || _valid19;
      if (!valid20) {
        const _errs99 = errors;
        if (data19 !== null) {
          const err38 = { instancePath: instancePath + "/composer.border.medium", schemaPath: "#/properties/composer.border.medium/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err38];
          } else {
            vErrors.push(err38);
          }
          errors++;
        }
        var _valid19 = _errs99 === errors;
        valid20 = valid20 || _valid19;
      }
      if (!valid20) {
        const err39 = { instancePath: instancePath + "/composer.border.medium", schemaPath: "#/properties/composer.border.medium/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err39];
        } else {
          vErrors.push(err39);
        }
        errors++;
      } else {
        errors = _errs97;
        if (vErrors !== null) {
          if (_errs97) {
            vErrors.length = _errs97;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.minimal"] !== void 0 && func0.call(data, "composer.border.minimal")) {
      let data20 = data["composer.border.minimal"];
      const _errs102 = errors;
      let valid21 = false;
      const _errs103 = errors;
      if (!validate27(data20, { instancePath: instancePath + "/composer.border.minimal", parentData: data, parentDataProperty: "composer.border.minimal", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid20 = _errs103 === errors;
      valid21 = valid21 || _valid20;
      if (!valid21) {
        const _errs104 = errors;
        if (data20 !== null) {
          const err40 = { instancePath: instancePath + "/composer.border.minimal", schemaPath: "#/properties/composer.border.minimal/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err40];
          } else {
            vErrors.push(err40);
          }
          errors++;
        }
        var _valid20 = _errs104 === errors;
        valid21 = valid21 || _valid20;
      }
      if (!valid21) {
        const err41 = { instancePath: instancePath + "/composer.border.minimal", schemaPath: "#/properties/composer.border.minimal/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err41];
        } else {
          vErrors.push(err41);
        }
        errors++;
      } else {
        errors = _errs102;
        if (vErrors !== null) {
          if (_errs102) {
            vErrors.length = _errs102;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.off"] !== void 0 && func0.call(data, "composer.border.off")) {
      let data21 = data["composer.border.off"];
      const _errs107 = errors;
      let valid22 = false;
      const _errs108 = errors;
      if (!validate27(data21, { instancePath: instancePath + "/composer.border.off", parentData: data, parentDataProperty: "composer.border.off", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid21 = _errs108 === errors;
      valid22 = valid22 || _valid21;
      if (!valid22) {
        const _errs109 = errors;
        if (data21 !== null) {
          const err42 = { instancePath: instancePath + "/composer.border.off", schemaPath: "#/properties/composer.border.off/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err42];
          } else {
            vErrors.push(err42);
          }
          errors++;
        }
        var _valid21 = _errs109 === errors;
        valid22 = valid22 || _valid21;
      }
      if (!valid22) {
        const err43 = { instancePath: instancePath + "/composer.border.off", schemaPath: "#/properties/composer.border.off/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err43];
        } else {
          vErrors.push(err43);
        }
        errors++;
      } else {
        errors = _errs107;
        if (vErrors !== null) {
          if (_errs107) {
            vErrors.length = _errs107;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["composer.border.xhigh"] !== void 0 && func0.call(data, "composer.border.xhigh")) {
      let data22 = data["composer.border.xhigh"];
      const _errs112 = errors;
      let valid23 = false;
      const _errs113 = errors;
      if (!validate27(data22, { instancePath: instancePath + "/composer.border.xhigh", parentData: data, parentDataProperty: "composer.border.xhigh", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid22 = _errs113 === errors;
      valid23 = valid23 || _valid22;
      if (!valid23) {
        const _errs114 = errors;
        if (data22 !== null) {
          const err44 = { instancePath: instancePath + "/composer.border.xhigh", schemaPath: "#/properties/composer.border.xhigh/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err44];
          } else {
            vErrors.push(err44);
          }
          errors++;
        }
        var _valid22 = _errs114 === errors;
        valid23 = valid23 || _valid22;
      }
      if (!valid23) {
        const err45 = { instancePath: instancePath + "/composer.border.xhigh", schemaPath: "#/properties/composer.border.xhigh/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err45];
        } else {
          vErrors.push(err45);
        }
        errors++;
      } else {
        errors = _errs112;
        if (vErrors !== null) {
          if (_errs112) {
            vErrors.length = _errs112;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["message.user.background"] !== void 0 && func0.call(data, "message.user.background")) {
      let data23 = data["message.user.background"];
      const _errs117 = errors;
      let valid24 = false;
      const _errs118 = errors;
      if (!validate27(data23, { instancePath: instancePath + "/message.user.background", parentData: data, parentDataProperty: "message.user.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid23 = _errs118 === errors;
      valid24 = valid24 || _valid23;
      if (!valid24) {
        const _errs119 = errors;
        if (data23 !== null) {
          const err46 = { instancePath: instancePath + "/message.user.background", schemaPath: "#/properties/message.user.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err46];
          } else {
            vErrors.push(err46);
          }
          errors++;
        }
        var _valid23 = _errs119 === errors;
        valid24 = valid24 || _valid23;
      }
      if (!valid24) {
        const err47 = { instancePath: instancePath + "/message.user.background", schemaPath: "#/properties/message.user.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err47];
        } else {
          vErrors.push(err47);
        }
        errors++;
      } else {
        errors = _errs117;
        if (vErrors !== null) {
          if (_errs117) {
            vErrors.length = _errs117;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["state.attention"] !== void 0 && func0.call(data, "state.attention")) {
      let data24 = data["state.attention"];
      const _errs122 = errors;
      let valid25 = false;
      const _errs123 = errors;
      if (!validate27(data24, { instancePath: instancePath + "/state.attention", parentData: data, parentDataProperty: "state.attention", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid24 = _errs123 === errors;
      valid25 = valid25 || _valid24;
      if (!valid25) {
        const _errs124 = errors;
        if (data24 !== null) {
          const err48 = { instancePath: instancePath + "/state.attention", schemaPath: "#/properties/state.attention/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err48];
          } else {
            vErrors.push(err48);
          }
          errors++;
        }
        var _valid24 = _errs124 === errors;
        valid25 = valid25 || _valid24;
      }
      if (!valid25) {
        const err49 = { instancePath: instancePath + "/state.attention", schemaPath: "#/properties/state.attention/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err49];
        } else {
          vErrors.push(err49);
        }
        errors++;
      } else {
        errors = _errs122;
        if (vErrors !== null) {
          if (_errs122) {
            vErrors.length = _errs122;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["state.complete"] !== void 0 && func0.call(data, "state.complete")) {
      let data25 = data["state.complete"];
      const _errs127 = errors;
      let valid26 = false;
      const _errs128 = errors;
      if (!validate27(data25, { instancePath: instancePath + "/state.complete", parentData: data, parentDataProperty: "state.complete", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid25 = _errs128 === errors;
      valid26 = valid26 || _valid25;
      if (!valid26) {
        const _errs129 = errors;
        if (data25 !== null) {
          const err50 = { instancePath: instancePath + "/state.complete", schemaPath: "#/properties/state.complete/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err50];
          } else {
            vErrors.push(err50);
          }
          errors++;
        }
        var _valid25 = _errs129 === errors;
        valid26 = valid26 || _valid25;
      }
      if (!valid26) {
        const err51 = { instancePath: instancePath + "/state.complete", schemaPath: "#/properties/state.complete/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err51];
        } else {
          vErrors.push(err51);
        }
        errors++;
      } else {
        errors = _errs127;
        if (vErrors !== null) {
          if (_errs127) {
            vErrors.length = _errs127;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["state.current"] !== void 0 && func0.call(data, "state.current")) {
      let data26 = data["state.current"];
      const _errs132 = errors;
      let valid27 = false;
      const _errs133 = errors;
      if (!validate27(data26, { instancePath: instancePath + "/state.current", parentData: data, parentDataProperty: "state.current", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid26 = _errs133 === errors;
      valid27 = valid27 || _valid26;
      if (!valid27) {
        const _errs134 = errors;
        if (data26 !== null) {
          const err52 = { instancePath: instancePath + "/state.current", schemaPath: "#/properties/state.current/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err52];
          } else {
            vErrors.push(err52);
          }
          errors++;
        }
        var _valid26 = _errs134 === errors;
        valid27 = valid27 || _valid26;
      }
      if (!valid27) {
        const err53 = { instancePath: instancePath + "/state.current", schemaPath: "#/properties/state.current/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err53];
        } else {
          vErrors.push(err53);
        }
        errors++;
      } else {
        errors = _errs132;
        if (vErrors !== null) {
          if (_errs132) {
            vErrors.length = _errs132;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["state.interrupted"] !== void 0 && func0.call(data, "state.interrupted")) {
      let data27 = data["state.interrupted"];
      const _errs137 = errors;
      let valid28 = false;
      const _errs138 = errors;
      if (!validate27(data27, { instancePath: instancePath + "/state.interrupted", parentData: data, parentDataProperty: "state.interrupted", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid27 = _errs138 === errors;
      valid28 = valid28 || _valid27;
      if (!valid28) {
        const _errs139 = errors;
        if (data27 !== null) {
          const err54 = { instancePath: instancePath + "/state.interrupted", schemaPath: "#/properties/state.interrupted/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err54];
          } else {
            vErrors.push(err54);
          }
          errors++;
        }
        var _valid27 = _errs139 === errors;
        valid28 = valid28 || _valid27;
      }
      if (!valid28) {
        const err55 = { instancePath: instancePath + "/state.interrupted", schemaPath: "#/properties/state.interrupted/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err55];
        } else {
          vErrors.push(err55);
        }
        errors++;
      } else {
        errors = _errs137;
        if (vErrors !== null) {
          if (_errs137) {
            vErrors.length = _errs137;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["state.ready"] !== void 0 && func0.call(data, "state.ready")) {
      let data28 = data["state.ready"];
      const _errs142 = errors;
      let valid29 = false;
      const _errs143 = errors;
      if (!validate27(data28, { instancePath: instancePath + "/state.ready", parentData: data, parentDataProperty: "state.ready", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid28 = _errs143 === errors;
      valid29 = valid29 || _valid28;
      if (!valid29) {
        const _errs144 = errors;
        if (data28 !== null) {
          const err56 = { instancePath: instancePath + "/state.ready", schemaPath: "#/properties/state.ready/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err56];
          } else {
            vErrors.push(err56);
          }
          errors++;
        }
        var _valid28 = _errs144 === errors;
        valid29 = valid29 || _valid28;
      }
      if (!valid29) {
        const err57 = { instancePath: instancePath + "/state.ready", schemaPath: "#/properties/state.ready/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err57];
        } else {
          vErrors.push(err57);
        }
        errors++;
      } else {
        errors = _errs142;
        if (vErrors !== null) {
          if (_errs142) {
            vErrors.length = _errs142;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["state.unavailable"] !== void 0 && func0.call(data, "state.unavailable")) {
      let data29 = data["state.unavailable"];
      const _errs147 = errors;
      let valid30 = false;
      const _errs148 = errors;
      if (!validate27(data29, { instancePath: instancePath + "/state.unavailable", parentData: data, parentDataProperty: "state.unavailable", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid29 = _errs148 === errors;
      valid30 = valid30 || _valid29;
      if (!valid30) {
        const _errs149 = errors;
        if (data29 !== null) {
          const err58 = { instancePath: instancePath + "/state.unavailable", schemaPath: "#/properties/state.unavailable/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err58];
          } else {
            vErrors.push(err58);
          }
          errors++;
        }
        var _valid29 = _errs149 === errors;
        valid30 = valid30 || _valid29;
      }
      if (!valid30) {
        const err59 = { instancePath: instancePath + "/state.unavailable", schemaPath: "#/properties/state.unavailable/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err59];
        } else {
          vErrors.push(err59);
        }
        errors++;
      } else {
        errors = _errs147;
        if (vErrors !== null) {
          if (_errs147) {
            vErrors.length = _errs147;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["state.working"] !== void 0 && func0.call(data, "state.working")) {
      let data30 = data["state.working"];
      const _errs152 = errors;
      let valid31 = false;
      const _errs153 = errors;
      if (!validate27(data30, { instancePath: instancePath + "/state.working", parentData: data, parentDataProperty: "state.working", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid30 = _errs153 === errors;
      valid31 = valid31 || _valid30;
      if (!valid31) {
        const _errs154 = errors;
        if (data30 !== null) {
          const err60 = { instancePath: instancePath + "/state.working", schemaPath: "#/properties/state.working/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err60];
          } else {
            vErrors.push(err60);
          }
          errors++;
        }
        var _valid30 = _errs154 === errors;
        valid31 = valid31 || _valid30;
      }
      if (!valid31) {
        const err61 = { instancePath: instancePath + "/state.working", schemaPath: "#/properties/state.working/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err61];
        } else {
          vErrors.push(err61);
        }
        errors++;
      } else {
        errors = _errs152;
        if (vErrors !== null) {
          if (_errs152) {
            vErrors.length = _errs152;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.accent"] !== void 0 && func0.call(data, "ui.accent")) {
      let data31 = data["ui.accent"];
      const _errs157 = errors;
      let valid32 = false;
      const _errs158 = errors;
      if (!validate27(data31, { instancePath: instancePath + "/ui.accent", parentData: data, parentDataProperty: "ui.accent", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid31 = _errs158 === errors;
      valid32 = valid32 || _valid31;
      if (!valid32) {
        const _errs159 = errors;
        if (data31 !== null) {
          const err62 = { instancePath: instancePath + "/ui.accent", schemaPath: "#/properties/ui.accent/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err62];
          } else {
            vErrors.push(err62);
          }
          errors++;
        }
        var _valid31 = _errs159 === errors;
        valid32 = valid32 || _valid31;
      }
      if (!valid32) {
        const err63 = { instancePath: instancePath + "/ui.accent", schemaPath: "#/properties/ui.accent/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err63];
        } else {
          vErrors.push(err63);
        }
        errors++;
      } else {
        errors = _errs157;
        if (vErrors !== null) {
          if (_errs157) {
            vErrors.length = _errs157;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.background"] !== void 0 && func0.call(data, "ui.background")) {
      let data32 = data["ui.background"];
      const _errs162 = errors;
      let valid33 = false;
      const _errs163 = errors;
      if (!validate27(data32, { instancePath: instancePath + "/ui.background", parentData: data, parentDataProperty: "ui.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid32 = _errs163 === errors;
      valid33 = valid33 || _valid32;
      if (!valid33) {
        const _errs164 = errors;
        if (data32 !== null) {
          const err64 = { instancePath: instancePath + "/ui.background", schemaPath: "#/properties/ui.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err64];
          } else {
            vErrors.push(err64);
          }
          errors++;
        }
        var _valid32 = _errs164 === errors;
        valid33 = valid33 || _valid32;
      }
      if (!valid33) {
        const err65 = { instancePath: instancePath + "/ui.background", schemaPath: "#/properties/ui.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err65];
        } else {
          vErrors.push(err65);
        }
        errors++;
      } else {
        errors = _errs162;
        if (vErrors !== null) {
          if (_errs162) {
            vErrors.length = _errs162;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.border"] !== void 0 && func0.call(data, "ui.border")) {
      let data33 = data["ui.border"];
      const _errs167 = errors;
      let valid34 = false;
      const _errs168 = errors;
      if (!validate27(data33, { instancePath: instancePath + "/ui.border", parentData: data, parentDataProperty: "ui.border", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid33 = _errs168 === errors;
      valid34 = valid34 || _valid33;
      if (!valid34) {
        const _errs169 = errors;
        if (data33 !== null) {
          const err66 = { instancePath: instancePath + "/ui.border", schemaPath: "#/properties/ui.border/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err66];
          } else {
            vErrors.push(err66);
          }
          errors++;
        }
        var _valid33 = _errs169 === errors;
        valid34 = valid34 || _valid33;
      }
      if (!valid34) {
        const err67 = { instancePath: instancePath + "/ui.border", schemaPath: "#/properties/ui.border/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err67];
        } else {
          vErrors.push(err67);
        }
        errors++;
      } else {
        errors = _errs167;
        if (vErrors !== null) {
          if (_errs167) {
            vErrors.length = _errs167;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.border.focus"] !== void 0 && func0.call(data, "ui.border.focus")) {
      let data34 = data["ui.border.focus"];
      const _errs172 = errors;
      let valid35 = false;
      const _errs173 = errors;
      if (!validate27(data34, { instancePath: instancePath + "/ui.border.focus", parentData: data, parentDataProperty: "ui.border.focus", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid34 = _errs173 === errors;
      valid35 = valid35 || _valid34;
      if (!valid35) {
        const _errs174 = errors;
        if (data34 !== null) {
          const err68 = { instancePath: instancePath + "/ui.border.focus", schemaPath: "#/properties/ui.border.focus/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err68];
          } else {
            vErrors.push(err68);
          }
          errors++;
        }
        var _valid34 = _errs174 === errors;
        valid35 = valid35 || _valid34;
      }
      if (!valid35) {
        const err69 = { instancePath: instancePath + "/ui.border.focus", schemaPath: "#/properties/ui.border.focus/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err69];
        } else {
          vErrors.push(err69);
        }
        errors++;
      } else {
        errors = _errs172;
        if (vErrors !== null) {
          if (_errs172) {
            vErrors.length = _errs172;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.cursor"] !== void 0 && func0.call(data, "ui.cursor")) {
      let data35 = data["ui.cursor"];
      const _errs177 = errors;
      let valid36 = false;
      const _errs178 = errors;
      if (!validate27(data35, { instancePath: instancePath + "/ui.cursor", parentData: data, parentDataProperty: "ui.cursor", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid35 = _errs178 === errors;
      valid36 = valid36 || _valid35;
      if (!valid36) {
        const _errs179 = errors;
        if (data35 !== null) {
          const err70 = { instancePath: instancePath + "/ui.cursor", schemaPath: "#/properties/ui.cursor/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err70];
          } else {
            vErrors.push(err70);
          }
          errors++;
        }
        var _valid35 = _errs179 === errors;
        valid36 = valid36 || _valid35;
      }
      if (!valid36) {
        const err71 = { instancePath: instancePath + "/ui.cursor", schemaPath: "#/properties/ui.cursor/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err71];
        } else {
          vErrors.push(err71);
        }
        errors++;
      } else {
        errors = _errs177;
        if (vErrors !== null) {
          if (_errs177) {
            vErrors.length = _errs177;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.error"] !== void 0 && func0.call(data, "ui.error")) {
      let data36 = data["ui.error"];
      const _errs182 = errors;
      let valid37 = false;
      const _errs183 = errors;
      if (!validate27(data36, { instancePath: instancePath + "/ui.error", parentData: data, parentDataProperty: "ui.error", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid36 = _errs183 === errors;
      valid37 = valid37 || _valid36;
      if (!valid37) {
        const _errs184 = errors;
        if (data36 !== null) {
          const err72 = { instancePath: instancePath + "/ui.error", schemaPath: "#/properties/ui.error/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err72];
          } else {
            vErrors.push(err72);
          }
          errors++;
        }
        var _valid36 = _errs184 === errors;
        valid37 = valid37 || _valid36;
      }
      if (!valid37) {
        const err73 = { instancePath: instancePath + "/ui.error", schemaPath: "#/properties/ui.error/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err73];
        } else {
          vErrors.push(err73);
        }
        errors++;
      } else {
        errors = _errs182;
        if (vErrors !== null) {
          if (_errs182) {
            vErrors.length = _errs182;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.scrollbar.thumb"] !== void 0 && func0.call(data, "ui.scrollbar.thumb")) {
      let data37 = data["ui.scrollbar.thumb"];
      const _errs187 = errors;
      let valid38 = false;
      const _errs188 = errors;
      if (!validate27(data37, { instancePath: instancePath + "/ui.scrollbar.thumb", parentData: data, parentDataProperty: "ui.scrollbar.thumb", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid37 = _errs188 === errors;
      valid38 = valid38 || _valid37;
      if (!valid38) {
        const _errs189 = errors;
        if (data37 !== null) {
          const err74 = { instancePath: instancePath + "/ui.scrollbar.thumb", schemaPath: "#/properties/ui.scrollbar.thumb/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err74];
          } else {
            vErrors.push(err74);
          }
          errors++;
        }
        var _valid37 = _errs189 === errors;
        valid38 = valid38 || _valid37;
      }
      if (!valid38) {
        const err75 = { instancePath: instancePath + "/ui.scrollbar.thumb", schemaPath: "#/properties/ui.scrollbar.thumb/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err75];
        } else {
          vErrors.push(err75);
        }
        errors++;
      } else {
        errors = _errs187;
        if (vErrors !== null) {
          if (_errs187) {
            vErrors.length = _errs187;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.scrollbar.track"] !== void 0 && func0.call(data, "ui.scrollbar.track")) {
      let data38 = data["ui.scrollbar.track"];
      const _errs192 = errors;
      let valid39 = false;
      const _errs193 = errors;
      if (!validate27(data38, { instancePath: instancePath + "/ui.scrollbar.track", parentData: data, parentDataProperty: "ui.scrollbar.track", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid38 = _errs193 === errors;
      valid39 = valid39 || _valid38;
      if (!valid39) {
        const _errs194 = errors;
        if (data38 !== null) {
          const err76 = { instancePath: instancePath + "/ui.scrollbar.track", schemaPath: "#/properties/ui.scrollbar.track/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err76];
          } else {
            vErrors.push(err76);
          }
          errors++;
        }
        var _valid38 = _errs194 === errors;
        valid39 = valid39 || _valid38;
      }
      if (!valid39) {
        const err77 = { instancePath: instancePath + "/ui.scrollbar.track", schemaPath: "#/properties/ui.scrollbar.track/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err77];
        } else {
          vErrors.push(err77);
        }
        errors++;
      } else {
        errors = _errs192;
        if (vErrors !== null) {
          if (_errs192) {
            vErrors.length = _errs192;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.selection.background"] !== void 0 && func0.call(data, "ui.selection.background")) {
      let data39 = data["ui.selection.background"];
      const _errs197 = errors;
      let valid40 = false;
      const _errs198 = errors;
      if (!validate27(data39, { instancePath: instancePath + "/ui.selection.background", parentData: data, parentDataProperty: "ui.selection.background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid39 = _errs198 === errors;
      valid40 = valid40 || _valid39;
      if (!valid40) {
        const _errs199 = errors;
        if (data39 !== null) {
          const err78 = { instancePath: instancePath + "/ui.selection.background", schemaPath: "#/properties/ui.selection.background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err78];
          } else {
            vErrors.push(err78);
          }
          errors++;
        }
        var _valid39 = _errs199 === errors;
        valid40 = valid40 || _valid39;
      }
      if (!valid40) {
        const err79 = { instancePath: instancePath + "/ui.selection.background", schemaPath: "#/properties/ui.selection.background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err79];
        } else {
          vErrors.push(err79);
        }
        errors++;
      } else {
        errors = _errs197;
        if (vErrors !== null) {
          if (_errs197) {
            vErrors.length = _errs197;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.selection.foreground"] !== void 0 && func0.call(data, "ui.selection.foreground")) {
      let data40 = data["ui.selection.foreground"];
      const _errs202 = errors;
      let valid41 = false;
      const _errs203 = errors;
      if (!validate27(data40, { instancePath: instancePath + "/ui.selection.foreground", parentData: data, parentDataProperty: "ui.selection.foreground", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid40 = _errs203 === errors;
      valid41 = valid41 || _valid40;
      if (!valid41) {
        const _errs204 = errors;
        if (data40 !== null) {
          const err80 = { instancePath: instancePath + "/ui.selection.foreground", schemaPath: "#/properties/ui.selection.foreground/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err80];
          } else {
            vErrors.push(err80);
          }
          errors++;
        }
        var _valid40 = _errs204 === errors;
        valid41 = valid41 || _valid40;
      }
      if (!valid41) {
        const err81 = { instancePath: instancePath + "/ui.selection.foreground", schemaPath: "#/properties/ui.selection.foreground/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err81];
        } else {
          vErrors.push(err81);
        }
        errors++;
      } else {
        errors = _errs202;
        if (vErrors !== null) {
          if (_errs202) {
            vErrors.length = _errs202;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.success"] !== void 0 && func0.call(data, "ui.success")) {
      let data41 = data["ui.success"];
      const _errs207 = errors;
      let valid42 = false;
      const _errs208 = errors;
      if (!validate27(data41, { instancePath: instancePath + "/ui.success", parentData: data, parentDataProperty: "ui.success", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid41 = _errs208 === errors;
      valid42 = valid42 || _valid41;
      if (!valid42) {
        const _errs209 = errors;
        if (data41 !== null) {
          const err82 = { instancePath: instancePath + "/ui.success", schemaPath: "#/properties/ui.success/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err82];
          } else {
            vErrors.push(err82);
          }
          errors++;
        }
        var _valid41 = _errs209 === errors;
        valid42 = valid42 || _valid41;
      }
      if (!valid42) {
        const err83 = { instancePath: instancePath + "/ui.success", schemaPath: "#/properties/ui.success/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err83];
        } else {
          vErrors.push(err83);
        }
        errors++;
      } else {
        errors = _errs207;
        if (vErrors !== null) {
          if (_errs207) {
            vErrors.length = _errs207;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.text.primary"] !== void 0 && func0.call(data, "ui.text.primary")) {
      let data42 = data["ui.text.primary"];
      const _errs212 = errors;
      let valid43 = false;
      const _errs213 = errors;
      if (!validate27(data42, { instancePath: instancePath + "/ui.text.primary", parentData: data, parentDataProperty: "ui.text.primary", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid42 = _errs213 === errors;
      valid43 = valid43 || _valid42;
      if (!valid43) {
        const _errs214 = errors;
        if (data42 !== null) {
          const err84 = { instancePath: instancePath + "/ui.text.primary", schemaPath: "#/properties/ui.text.primary/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err84];
          } else {
            vErrors.push(err84);
          }
          errors++;
        }
        var _valid42 = _errs214 === errors;
        valid43 = valid43 || _valid42;
      }
      if (!valid43) {
        const err85 = { instancePath: instancePath + "/ui.text.primary", schemaPath: "#/properties/ui.text.primary/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err85];
        } else {
          vErrors.push(err85);
        }
        errors++;
      } else {
        errors = _errs212;
        if (vErrors !== null) {
          if (_errs212) {
            vErrors.length = _errs212;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.text.secondary"] !== void 0 && func0.call(data, "ui.text.secondary")) {
      let data43 = data["ui.text.secondary"];
      const _errs217 = errors;
      let valid44 = false;
      const _errs218 = errors;
      if (!validate27(data43, { instancePath: instancePath + "/ui.text.secondary", parentData: data, parentDataProperty: "ui.text.secondary", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid43 = _errs218 === errors;
      valid44 = valid44 || _valid43;
      if (!valid44) {
        const _errs219 = errors;
        if (data43 !== null) {
          const err86 = { instancePath: instancePath + "/ui.text.secondary", schemaPath: "#/properties/ui.text.secondary/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err86];
          } else {
            vErrors.push(err86);
          }
          errors++;
        }
        var _valid43 = _errs219 === errors;
        valid44 = valid44 || _valid43;
      }
      if (!valid44) {
        const err87 = { instancePath: instancePath + "/ui.text.secondary", schemaPath: "#/properties/ui.text.secondary/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err87];
        } else {
          vErrors.push(err87);
        }
        errors++;
      } else {
        errors = _errs217;
        if (vErrors !== null) {
          if (_errs217) {
            vErrors.length = _errs217;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data["ui.text.tertiary"] !== void 0 && func0.call(data, "ui.text.tertiary")) {
      let data44 = data["ui.text.tertiary"];
      const _errs222 = errors;
      let valid45 = false;
      const _errs223 = errors;
      if (!validate27(data44, { instancePath: instancePath + "/ui.text.tertiary", parentData: data, parentDataProperty: "ui.text.tertiary", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid44 = _errs223 === errors;
      valid45 = valid45 || _valid44;
      if (!valid45) {
        const _errs224 = errors;
        if (data44 !== null) {
          const err88 = { instancePath: instancePath + "/ui.text.tertiary", schemaPath: "#/properties/ui.text.tertiary/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err88];
          } else {
            vErrors.push(err88);
          }
          errors++;
        }
        var _valid44 = _errs224 === errors;
        valid45 = valid45 || _valid44;
      }
      if (!valid45) {
        const err89 = { instancePath: instancePath + "/ui.text.tertiary", schemaPath: "#/properties/ui.text.tertiary/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err89];
        } else {
          vErrors.push(err89);
        }
        errors++;
      } else {
        errors = _errs222;
        if (vErrors !== null) {
          if (_errs222) {
            vErrors.length = _errs222;
          } else {
            vErrors = null;
          }
        }
      }
    }
  } else {
    const err90 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err90];
    } else {
      vErrors.push(err90);
    }
    errors++;
  }
  validate26.errors = vErrors;
  return errors === 0;
}
var pattern2 = new RegExp("[/\\\\\\p{Cc}]", "u");
function validate75(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  const _errs2 = errors;
  const _errs3 = errors;
  if (typeof data === "string") {
    if (!pattern2.test(data)) {
      const err0 = {};
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
  }
  var valid0 = _errs3 === errors;
  if (valid0) {
    const err1 = { instancePath, schemaPath: "#/not", keyword: "not", params: {}, message: "must NOT be valid" };
    if (vErrors === null) {
      vErrors = [err1];
    } else {
      vErrors.push(err1);
    }
    errors++;
  } else {
    errors = _errs2;
    if (vErrors !== null) {
      if (_errs2) {
        vErrors.length = _errs2;
      } else {
        vErrors = null;
      }
    }
  }
  if (typeof data === "string") {
    if (func48(data) > 256) {
      const err2 = { instancePath, schemaPath: "#/maxLength", keyword: "maxLength", params: { limit: 256 }, message: "must NOT have more than 256 characters" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (func48(data) < 1) {
      const err3 = { instancePath, schemaPath: "#/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
  } else {
    const err4 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "string" }, message: "must be string" };
    if (vErrors === null) {
      vErrors = [err4];
    } else {
      vErrors.push(err4);
    }
    errors++;
  }
  validate75.errors = vErrors;
  return errors === 0;
}
function validate79(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  const _errs0 = errors;
  let valid0 = false;
  const _errs1 = errors;
  if (!validate27(data, { instancePath, parentData, parentDataProperty, rootData })) {
    vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
    errors = vErrors.length;
  }
  var _valid0 = _errs1 === errors;
  valid0 = valid0 || _valid0;
  if (!valid0) {
    const _errs2 = errors;
    if ("auto" !== data) {
      const err0 = { instancePath, schemaPath: "#/anyOf/1/const", keyword: "const", params: { allowedValue: "auto" }, message: "must be equal to constant" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    var _valid0 = _errs2 === errors;
    valid0 = valid0 || _valid0;
  }
  if (!valid0) {
    const err1 = { instancePath, schemaPath: "#/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
    if (vErrors === null) {
      vErrors = [err1];
    } else {
      vErrors.push(err1);
    }
    errors++;
  } else {
    errors = _errs0;
    if (vErrors !== null) {
      if (_errs0) {
        vErrors.length = _errs0;
      } else {
        vErrors = null;
      }
    }
  }
  validate79.errors = vErrors;
  return errors === 0;
}
function validate77(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.background !== void 0 && func0.call(data, "background")) {
      let data0 = data.background;
      const _errs2 = errors;
      let valid1 = false;
      const _errs3 = errors;
      if (!validate27(data0, { instancePath: instancePath + "/background", parentData: data, parentDataProperty: "background", rootData })) {
        vErrors = vErrors === null ? validate27.errors : vErrors.concat(validate27.errors);
        errors = vErrors.length;
      }
      var _valid0 = _errs3 === errors;
      valid1 = valid1 || _valid0;
      if (!valid1) {
        const _errs4 = errors;
        if (data0 !== null) {
          const err0 = { instancePath: instancePath + "/background", schemaPath: "#/properties/background/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err0];
          } else {
            vErrors.push(err0);
          }
          errors++;
        }
        var _valid0 = _errs4 === errors;
        valid1 = valid1 || _valid0;
      }
      if (!valid1) {
        const err1 = { instancePath: instancePath + "/background", schemaPath: "#/properties/background/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err1];
        } else {
          vErrors.push(err1);
        }
        errors++;
      } else {
        errors = _errs2;
        if (vErrors !== null) {
          if (_errs2) {
            vErrors.length = _errs2;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data.foreground !== void 0 && func0.call(data, "foreground")) {
      let data1 = data.foreground;
      const _errs7 = errors;
      let valid2 = false;
      const _errs8 = errors;
      if (!validate79(data1, { instancePath: instancePath + "/foreground", parentData: data, parentDataProperty: "foreground", rootData })) {
        vErrors = vErrors === null ? validate79.errors : vErrors.concat(validate79.errors);
        errors = vErrors.length;
      }
      var _valid1 = _errs8 === errors;
      valid2 = valid2 || _valid1;
      if (!valid2) {
        const _errs9 = errors;
        if (data1 !== null) {
          const err2 = { instancePath: instancePath + "/foreground", schemaPath: "#/properties/foreground/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err2];
          } else {
            vErrors.push(err2);
          }
          errors++;
        }
        var _valid1 = _errs9 === errors;
        valid2 = valid2 || _valid1;
      }
      if (!valid2) {
        const err3 = { instancePath: instancePath + "/foreground", schemaPath: "#/properties/foreground/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      } else {
        errors = _errs7;
        if (vErrors !== null) {
          if (_errs7) {
            vErrors.length = _errs7;
          } else {
            vErrors = null;
          }
        }
      }
    }
  } else {
    const err4 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err4];
    } else {
      vErrors.push(err4);
    }
    errors++;
  }
  validate77.errors = vErrors;
  return errors === 0;
}
function validate74(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    for (const key0 of Object.keys(data)) {
      const _errs1 = errors;
      if (!validate75(key0, { instancePath, parentData: data, parentDataProperty, rootData })) {
        vErrors = vErrors === null ? validate75.errors : vErrors.concat(validate75.errors);
        errors = vErrors.length;
      }
      var valid0 = _errs1 === errors;
      if (!valid0) {
        const err0 = { instancePath, schemaPath: "#/propertyNames", keyword: "propertyNames", params: { propertyName: key0 }, message: "property name must be valid" };
        if (vErrors === null) {
          vErrors = [err0];
        } else {
          vErrors.push(err0);
        }
        errors++;
      }
    }
    for (const key1 of Object.keys(data)) {
      let data0 = data[key1];
      const _errs4 = errors;
      let valid2 = false;
      const _errs5 = errors;
      if (!validate77(data0, { instancePath: instancePath + "/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), parentData: data, parentDataProperty: key1, rootData })) {
        vErrors = vErrors === null ? validate77.errors : vErrors.concat(validate77.errors);
        errors = vErrors.length;
      }
      var _valid0 = _errs5 === errors;
      valid2 = valid2 || _valid0;
      if (!valid2) {
        const _errs6 = errors;
        if (data0 !== null) {
          const err1 = { instancePath: instancePath + "/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/additionalProperties/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err1];
          } else {
            vErrors.push(err1);
          }
          errors++;
        }
        var _valid0 = _errs6 === errors;
        valid2 = valid2 || _valid0;
      }
      if (!valid2) {
        const err2 = { instancePath: instancePath + "/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/additionalProperties/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err2];
        } else {
          vErrors.push(err2);
        }
        errors++;
      } else {
        errors = _errs4;
        if (vErrors !== null) {
          if (_errs4) {
            vErrors.length = _errs4;
          } else {
            vErrors = null;
          }
        }
      }
    }
  } else {
    const err3 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err3];
    } else {
      vErrors.push(err3);
    }
    errors++;
  }
  validate74.errors = vErrors;
  return errors === 0;
}
function validate25(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.roles !== void 0 && func0.call(data, "roles")) {
      if (!validate26(data.roles, { instancePath: instancePath + "/roles", parentData: data, parentDataProperty: "roles", rootData })) {
        vErrors = vErrors === null ? validate26.errors : vErrors.concat(validate26.errors);
        errors = vErrors.length;
      }
    }
    if (data.runtimeColors !== void 0 && func0.call(data, "runtimeColors")) {
      if (!validate74(data.runtimeColors, { instancePath: instancePath + "/runtimeColors", parentData: data, parentDataProperty: "runtimeColors", rootData })) {
        vErrors = vErrors === null ? validate74.errors : vErrors.concat(validate74.errors);
        errors = vErrors.length;
      }
    }
  } else {
    const err0 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err0];
    } else {
      vErrors.push(err0);
    }
    errors++;
  }
  validate25.errors = vErrors;
  return errors === 0;
}
var pattern3 = new RegExp("^(?:[^:/\\\\\\p{Cc}]+:)?[^:/\\\\\\p{Cc}]+$(?![\\s\\S])", "u");
function validate88(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  const _errs2 = errors;
  const _errs3 = errors;
  if (!(data === "." || data === ".." || data === "builtin:." || data === "builtin:.." || data === "preset:." || data === "preset:.." || data === "user:." || data === "user:..")) {
    const err0 = {};
    if (vErrors === null) {
      vErrors = [err0];
    } else {
      vErrors.push(err0);
    }
    errors++;
  }
  var valid0 = _errs3 === errors;
  if (valid0) {
    const err1 = { instancePath, schemaPath: "#/not", keyword: "not", params: {}, message: "must NOT be valid" };
    if (vErrors === null) {
      vErrors = [err1];
    } else {
      vErrors.push(err1);
    }
    errors++;
  } else {
    errors = _errs2;
    if (vErrors !== null) {
      if (_errs2) {
        vErrors.length = _errs2;
      } else {
        vErrors = null;
      }
    }
  }
  if (typeof data === "string") {
    if (func48(data) > 513) {
      const err2 = { instancePath, schemaPath: "#/maxLength", keyword: "maxLength", params: { limit: 513 }, message: "must NOT have more than 513 characters" };
      if (vErrors === null) {
        vErrors = [err2];
      } else {
        vErrors.push(err2);
      }
      errors++;
    }
    if (func48(data) < 1) {
      const err3 = { instancePath, schemaPath: "#/minLength", keyword: "minLength", params: { limit: 1 }, message: "must NOT have fewer than 1 characters" };
      if (vErrors === null) {
        vErrors = [err3];
      } else {
        vErrors.push(err3);
      }
      errors++;
    }
    if (!pattern3.test(data)) {
      const err4 = { instancePath, schemaPath: "#/pattern", keyword: "pattern", params: { pattern: "^(?:[^:/\\\\\\p{Cc}]+:)?[^:/\\\\\\p{Cc}]+$(?![\\s\\S])" }, message: 'must match pattern "^(?:[^:/\\\\\\p{Cc}]+:)?[^:/\\\\\\p{Cc}]+$(?![\\s\\S])"' };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
  } else {
    const err5 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "string" }, message: "must be string" };
    if (vErrors === null) {
      vErrors = [err5];
    } else {
      vErrors.push(err5);
    }
    errors++;
  }
  validate88.errors = vErrors;
  return errors === 0;
}
function validate87(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  const _errs0 = errors;
  let valid0 = false;
  const _errs1 = errors;
  if (!validate88(data, { instancePath, parentData, parentDataProperty, rootData })) {
    vErrors = vErrors === null ? validate88.errors : vErrors.concat(validate88.errors);
    errors = vErrors.length;
  }
  var _valid0 = _errs1 === errors;
  valid0 = valid0 || _valid0;
  if (!valid0) {
    const _errs2 = errors;
    if (data && typeof data == "object" && !Array.isArray(data)) {
      if (data.kind === void 0 || !func0.call(data, "kind")) {
        const err0 = { instancePath, schemaPath: "#/anyOf/1/required", keyword: "required", params: { missingProperty: "kind" }, message: "must have required property 'kind'" };
        if (vErrors === null) {
          vErrors = [err0];
        } else {
          vErrors.push(err0);
        }
        errors++;
      }
      if (data.light === void 0 || !func0.call(data, "light")) {
        const err1 = { instancePath, schemaPath: "#/anyOf/1/required", keyword: "required", params: { missingProperty: "light" }, message: "must have required property 'light'" };
        if (vErrors === null) {
          vErrors = [err1];
        } else {
          vErrors.push(err1);
        }
        errors++;
      }
      if (data.dark === void 0 || !func0.call(data, "dark")) {
        const err2 = { instancePath, schemaPath: "#/anyOf/1/required", keyword: "required", params: { missingProperty: "dark" }, message: "must have required property 'dark'" };
        if (vErrors === null) {
          vErrors = [err2];
        } else {
          vErrors.push(err2);
        }
        errors++;
      }
      if (data.dark !== void 0 && func0.call(data, "dark")) {
        if (!validate88(data.dark, { instancePath: instancePath + "/dark", parentData: data, parentDataProperty: "dark", rootData })) {
          vErrors = vErrors === null ? validate88.errors : vErrors.concat(validate88.errors);
          errors = vErrors.length;
        }
      }
      if (data.kind !== void 0 && func0.call(data, "kind")) {
        if ("appearance" !== data.kind) {
          const err3 = { instancePath: instancePath + "/kind", schemaPath: "#/anyOf/1/properties/kind/const", keyword: "const", params: { allowedValue: "appearance" }, message: "must be equal to constant" };
          if (vErrors === null) {
            vErrors = [err3];
          } else {
            vErrors.push(err3);
          }
          errors++;
        }
      }
      if (data.light !== void 0 && func0.call(data, "light")) {
        if (!validate88(data.light, { instancePath: instancePath + "/light", parentData: data, parentDataProperty: "light", rootData })) {
          vErrors = vErrors === null ? validate88.errors : vErrors.concat(validate88.errors);
          errors = vErrors.length;
        }
      }
    } else {
      const err4 = { instancePath, schemaPath: "#/anyOf/1/type", keyword: "type", params: { type: "object" }, message: "must be object" };
      if (vErrors === null) {
        vErrors = [err4];
      } else {
        vErrors.push(err4);
      }
      errors++;
    }
    var _valid0 = _errs2 === errors;
    valid0 = valid0 || _valid0;
    if (!valid0) {
      const _errs7 = errors;
      const _errs8 = errors;
      const _errs9 = errors;
      const _errs10 = errors;
      let valid3 = false;
      const _errs11 = errors;
      if (typeof data !== "string") {
        const err5 = {};
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      }
      var _valid1 = _errs11 === errors;
      valid3 = valid3 || _valid1;
      if (!valid3) {
        const _errs13 = errors;
        if (errors === _errs13) {
          if (data && typeof data == "object" && !Array.isArray(data)) {
            let missing0;
            if ((data.kind === void 0 || !func0.call(data, "kind")) && (missing0 = "kind")) {
              const err6 = {};
              if (vErrors === null) {
                vErrors = [err6];
              } else {
                vErrors.push(err6);
              }
              errors++;
            } else {
              if (data.kind !== void 0 && func0.call(data, "kind")) {
                if ("appearance" !== data.kind) {
                  const err7 = {};
                  if (vErrors === null) {
                    vErrors = [err7];
                  } else {
                    vErrors.push(err7);
                  }
                  errors++;
                }
              }
            }
          } else {
            const err8 = {};
            if (vErrors === null) {
              vErrors = [err8];
            } else {
              vErrors.push(err8);
            }
            errors++;
          }
        }
        var _valid1 = _errs13 === errors;
        valid3 = valid3 || _valid1;
      }
      if (!valid3) {
        const err9 = {};
        if (vErrors === null) {
          vErrors = [err9];
        } else {
          vErrors.push(err9);
        }
        errors++;
      } else {
        errors = _errs10;
        if (vErrors !== null) {
          if (_errs10) {
            vErrors.length = _errs10;
          } else {
            vErrors = null;
          }
        }
      }
      var valid2 = _errs9 === errors;
      if (valid2) {
        const err10 = { instancePath, schemaPath: "#/anyOf/2/not", keyword: "not", params: {}, message: "must NOT be valid" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      } else {
        errors = _errs8;
        if (vErrors !== null) {
          if (_errs8) {
            vErrors.length = _errs8;
          } else {
            vErrors = null;
          }
        }
      }
      var _valid0 = _errs7 === errors;
      valid0 = valid0 || _valid0;
    }
  }
  if (!valid0) {
    const err11 = { instancePath, schemaPath: "#/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
    if (vErrors === null) {
      vErrors = [err11];
    } else {
      vErrors.push(err11);
    }
    errors++;
  } else {
    errors = _errs0;
    if (vErrors !== null) {
      if (_errs0) {
        vErrors.length = _errs0;
      } else {
        vErrors = null;
      }
    }
  }
  validate87.errors = vErrors;
  return errors === 0;
}
function validate22(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.byTheme !== void 0 && func0.call(data, "byTheme")) {
      let data0 = data.byTheme;
      if (data0 && typeof data0 == "object" && !Array.isArray(data0)) {
        for (const key0 of Object.keys(data0)) {
          const _errs3 = errors;
          if (!validate23(key0, { instancePath: instancePath + "/byTheme", parentData: data0, parentDataProperty: "byTheme", rootData })) {
            vErrors = vErrors === null ? validate23.errors : vErrors.concat(validate23.errors);
            errors = vErrors.length;
          }
          var valid1 = _errs3 === errors;
          if (!valid1) {
            const err0 = { instancePath: instancePath + "/byTheme", schemaPath: "#/properties/byTheme/propertyNames", keyword: "propertyNames", params: { propertyName: key0 }, message: "property name must be valid" };
            if (vErrors === null) {
              vErrors = [err0];
            } else {
              vErrors.push(err0);
            }
            errors++;
          }
        }
        for (const key1 of Object.keys(data0)) {
          let data1 = data0[key1];
          const _errs6 = errors;
          let valid3 = false;
          const _errs7 = errors;
          if (!validate25(data1, { instancePath: instancePath + "/byTheme/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), parentData: data0, parentDataProperty: key1, rootData })) {
            vErrors = vErrors === null ? validate25.errors : vErrors.concat(validate25.errors);
            errors = vErrors.length;
          }
          var _valid0 = _errs7 === errors;
          valid3 = valid3 || _valid0;
          if (!valid3) {
            const _errs8 = errors;
            if (data1 !== null) {
              const err1 = { instancePath: instancePath + "/byTheme/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/properties/byTheme/additionalProperties/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
              if (vErrors === null) {
                vErrors = [err1];
              } else {
                vErrors.push(err1);
              }
              errors++;
            }
            var _valid0 = _errs8 === errors;
            valid3 = valid3 || _valid0;
          }
          if (!valid3) {
            const err2 = { instancePath: instancePath + "/byTheme/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/properties/byTheme/additionalProperties/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
            if (vErrors === null) {
              vErrors = [err2];
            } else {
              vErrors.push(err2);
            }
            errors++;
          } else {
            errors = _errs6;
            if (vErrors !== null) {
              if (_errs6) {
                vErrors.length = _errs6;
              } else {
                vErrors = null;
              }
            }
          }
        }
      } else {
        const err3 = { instancePath: instancePath + "/byTheme", schemaPath: "#/properties/byTheme/type", keyword: "type", params: { type: "object" }, message: "must be object" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      }
    }
    if (data.roles !== void 0 && func0.call(data, "roles")) {
      if (!validate26(data.roles, { instancePath: instancePath + "/roles", parentData: data, parentDataProperty: "roles", rootData })) {
        vErrors = vErrors === null ? validate26.errors : vErrors.concat(validate26.errors);
        errors = vErrors.length;
      }
    }
    if (data.runtimeColors !== void 0 && func0.call(data, "runtimeColors")) {
      if (!validate74(data.runtimeColors, { instancePath: instancePath + "/runtimeColors", parentData: data, parentDataProperty: "runtimeColors", rootData })) {
        vErrors = vErrors === null ? validate74.errors : vErrors.concat(validate74.errors);
        errors = vErrors.length;
      }
    }
    if (data.theme !== void 0 && func0.call(data, "theme")) {
      let data4 = data.theme;
      const _errs13 = errors;
      let valid4 = false;
      const _errs14 = errors;
      if (!validate87(data4, { instancePath: instancePath + "/theme", parentData: data, parentDataProperty: "theme", rootData })) {
        vErrors = vErrors === null ? validate87.errors : vErrors.concat(validate87.errors);
        errors = vErrors.length;
      }
      var _valid1 = _errs14 === errors;
      valid4 = valid4 || _valid1;
      if (!valid4) {
        const _errs15 = errors;
        if (data4 !== null) {
          const err4 = { instancePath: instancePath + "/theme", schemaPath: "#/properties/theme/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err4];
          } else {
            vErrors.push(err4);
          }
          errors++;
        }
        var _valid1 = _errs15 === errors;
        valid4 = valid4 || _valid1;
      }
      if (!valid4) {
        const err5 = { instancePath: instancePath + "/theme", schemaPath: "#/properties/theme/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err5];
        } else {
          vErrors.push(err5);
        }
        errors++;
      } else {
        errors = _errs13;
        if (vErrors !== null) {
          if (_errs13) {
            vErrors.length = _errs13;
          } else {
            vErrors = null;
          }
        }
      }
    }
  } else {
    const err6 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err6];
    } else {
      vErrors.push(err6);
    }
    errors++;
  }
  validate22.errors = vErrors;
  return errors === 0;
}
var func32 = require_equal().default;
var pattern4 = new RegExp(":", "u");
function validate96(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  if (!validate75(data, { instancePath, parentData, parentDataProperty, rootData })) {
    vErrors = vErrors === null ? validate75.errors : vErrors.concat(validate75.errors);
    errors = vErrors.length;
  }
  if (typeof data === "string") {
    if (!pattern4.test(data)) {
      const err0 = { instancePath, schemaPath: "#/allOf/1/pattern", keyword: "pattern", params: { pattern: ":" }, message: 'must match pattern ":"' };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
  } else {
    const err1 = { instancePath, schemaPath: "#/allOf/1/type", keyword: "type", params: { type: "string" }, message: "must be string" };
    if (vErrors === null) {
      vErrors = [err1];
    } else {
      vErrors.push(err1);
    }
    errors++;
  }
  validate96.errors = vErrors;
  return errors === 0;
}
function validate94(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  let vErrors = null;
  let errors = 0;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.groups !== void 0 && func0.call(data, "groups")) {
      let data0 = data.groups;
      const _errs2 = errors;
      let valid1 = false;
      const _errs3 = errors;
      if (Array.isArray(data0)) {
        const len0 = data0.length;
        for (let i0 = 0; i0 < len0; i0++) {
          if (!validate75(data0[i0], { instancePath: instancePath + "/groups/" + i0, parentData: data0, parentDataProperty: i0, rootData })) {
            vErrors = vErrors === null ? validate75.errors : vErrors.concat(validate75.errors);
            errors = vErrors.length;
          }
        }
        let i1 = data0.length;
        let j0;
        if (i1 > 1) {
          outer0: for (; i1--; ) {
            for (j0 = i1; j0--; ) {
              if (func32(data0[i1], data0[j0])) {
                const err0 = { instancePath: instancePath + "/groups", schemaPath: "#/properties/groups/anyOf/0/uniqueItems", keyword: "uniqueItems", params: { i: i1, j: j0 }, message: "must NOT have duplicate items (items ## " + j0 + " and " + i1 + " are identical)" };
                if (vErrors === null) {
                  vErrors = [err0];
                } else {
                  vErrors.push(err0);
                }
                errors++;
                break outer0;
              }
            }
          }
        }
      } else {
        const err1 = { instancePath: instancePath + "/groups", schemaPath: "#/properties/groups/anyOf/0/type", keyword: "type", params: { type: "array" }, message: "must be array" };
        if (vErrors === null) {
          vErrors = [err1];
        } else {
          vErrors.push(err1);
        }
        errors++;
      }
      var _valid0 = _errs3 === errors;
      valid1 = valid1 || _valid0;
      if (!valid1) {
        const _errs6 = errors;
        if (data0 !== null) {
          const err2 = { instancePath: instancePath + "/groups", schemaPath: "#/properties/groups/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
          if (vErrors === null) {
            vErrors = [err2];
          } else {
            vErrors.push(err2);
          }
          errors++;
        }
        var _valid0 = _errs6 === errors;
        valid1 = valid1 || _valid0;
      }
      if (!valid1) {
        const err3 = { instancePath: instancePath + "/groups", schemaPath: "#/properties/groups/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
        if (vErrors === null) {
          vErrors = [err3];
        } else {
          vErrors.push(err3);
        }
        errors++;
      } else {
        errors = _errs2;
        if (vErrors !== null) {
          if (_errs2) {
            vErrors.length = _errs2;
          } else {
            vErrors = null;
          }
        }
      }
    }
    if (data.ranks !== void 0 && func0.call(data, "ranks")) {
      let data2 = data.ranks;
      if (data2 && typeof data2 == "object" && !Array.isArray(data2)) {
        for (const key0 of Object.keys(data2)) {
          const _errs10 = errors;
          if (!validate96(key0, { instancePath: instancePath + "/ranks", parentData: data2, parentDataProperty: "ranks", rootData })) {
            vErrors = vErrors === null ? validate96.errors : vErrors.concat(validate96.errors);
            errors = vErrors.length;
          }
          var valid5 = _errs10 === errors;
          if (!valid5) {
            const err4 = { instancePath: instancePath + "/ranks", schemaPath: "#/properties/ranks/propertyNames", keyword: "propertyNames", params: { propertyName: key0 }, message: "property name must be valid" };
            if (vErrors === null) {
              vErrors = [err4];
            } else {
              vErrors.push(err4);
            }
            errors++;
          }
        }
        for (const key1 of Object.keys(data2)) {
          let data3 = data2[key1];
          const _errs13 = errors;
          let valid7 = false;
          const _errs14 = errors;
          if (!(typeof data3 == "number" && (!(data3 % 1) && !isNaN(data3)) && isFinite(data3))) {
            const err5 = { instancePath: instancePath + "/ranks/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/properties/ranks/additionalProperties/anyOf/0/type", keyword: "type", params: { type: "integer" }, message: "must be integer" };
            if (vErrors === null) {
              vErrors = [err5];
            } else {
              vErrors.push(err5);
            }
            errors++;
          }
          if (typeof data3 == "number" && isFinite(data3)) {
            if (data3 > 65535 || isNaN(data3)) {
              const err6 = { instancePath: instancePath + "/ranks/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/properties/ranks/additionalProperties/anyOf/0/maximum", keyword: "maximum", params: { comparison: "<=", limit: 65535 }, message: "must be <= 65535" };
              if (vErrors === null) {
                vErrors = [err6];
              } else {
                vErrors.push(err6);
              }
              errors++;
            }
            if (data3 < 0 || isNaN(data3)) {
              const err7 = { instancePath: instancePath + "/ranks/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/properties/ranks/additionalProperties/anyOf/0/minimum", keyword: "minimum", params: { comparison: ">=", limit: 0 }, message: "must be >= 0" };
              if (vErrors === null) {
                vErrors = [err7];
              } else {
                vErrors.push(err7);
              }
              errors++;
            }
          }
          var _valid1 = _errs14 === errors;
          valid7 = valid7 || _valid1;
          if (!valid7) {
            const _errs16 = errors;
            if (data3 !== null) {
              const err8 = { instancePath: instancePath + "/ranks/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/properties/ranks/additionalProperties/anyOf/1/type", keyword: "type", params: { type: "null" }, message: "must be null" };
              if (vErrors === null) {
                vErrors = [err8];
              } else {
                vErrors.push(err8);
              }
              errors++;
            }
            var _valid1 = _errs16 === errors;
            valid7 = valid7 || _valid1;
          }
          if (!valid7) {
            const err9 = { instancePath: instancePath + "/ranks/" + key1.replace(/~/g, "~0").replace(/\//g, "~1"), schemaPath: "#/properties/ranks/additionalProperties/anyOf", keyword: "anyOf", params: {}, message: "must match a schema in anyOf" };
            if (vErrors === null) {
              vErrors = [err9];
            } else {
              vErrors.push(err9);
            }
            errors++;
          } else {
            errors = _errs13;
            if (vErrors !== null) {
              if (_errs13) {
                vErrors.length = _errs13;
              } else {
                vErrors = null;
              }
            }
          }
        }
      } else {
        const err10 = { instancePath: instancePath + "/ranks", schemaPath: "#/properties/ranks/type", keyword: "type", params: { type: "object" }, message: "must be object" };
        if (vErrors === null) {
          vErrors = [err10];
        } else {
          vErrors.push(err10);
        }
        errors++;
      }
    }
  } else {
    const err11 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err11];
    } else {
      vErrors.push(err11);
    }
    errors++;
  }
  validate94.errors = vErrors;
  return errors === 0;
}
function validate21(data, { instancePath = "", parentData, parentDataProperty, rootData = data } = {}) {
  ;
  let vErrors = null;
  let errors = 0;
  if (data && typeof data == "object" && !Array.isArray(data)) {
    if (data.schema === void 0 || !func0.call(data, "schema")) {
      const err0 = { instancePath, schemaPath: "#/required", keyword: "required", params: { missingProperty: "schema" }, message: "must have required property 'schema'" };
      if (vErrors === null) {
        vErrors = [err0];
      } else {
        vErrors.push(err0);
      }
      errors++;
    }
    if (data.appearance !== void 0 && func0.call(data, "appearance")) {
      if (!validate22(data.appearance, { instancePath: instancePath + "/appearance", parentData: data, parentDataProperty: "appearance", rootData })) {
        vErrors = vErrors === null ? validate22.errors : vErrors.concat(validate22.errors);
        errors = vErrors.length;
      }
    }
    if (data.navigation !== void 0 && func0.call(data, "navigation")) {
      let data1 = data.navigation;
      if (data1 && typeof data1 == "object" && !Array.isArray(data1)) {
        if (data1.new !== void 0 && func0.call(data1, "new")) {
          if (!validate94(data1.new, { instancePath: instancePath + "/navigation/new", parentData: data1, parentDataProperty: "new", rootData })) {
            vErrors = vErrors === null ? validate94.errors : vErrors.concat(validate94.errors);
            errors = vErrors.length;
          }
        }
      } else {
        const err1 = { instancePath: instancePath + "/navigation", schemaPath: "#/properties/navigation/type", keyword: "type", params: { type: "object" }, message: "must be object" };
        if (vErrors === null) {
          vErrors = [err1];
        } else {
          vErrors.push(err1);
        }
        errors++;
      }
    }
    if (data.schema !== void 0 && func0.call(data, "schema")) {
      if ("monolex.presentation.v1" !== data.schema) {
        const err2 = { instancePath: instancePath + "/schema", schemaPath: "#/properties/schema/const", keyword: "const", params: { allowedValue: "monolex.presentation.v1" }, message: "must be equal to constant" };
        if (vErrors === null) {
          vErrors = [err2];
        } else {
          vErrors.push(err2);
        }
        errors++;
      }
    }
  } else {
    const err3 = { instancePath, schemaPath: "#/type", keyword: "type", params: { type: "object" }, message: "must be object" };
    if (vErrors === null) {
      vErrors = [err3];
    } else {
      vErrors.push(err3);
    }
    errors++;
  }
  validate21.errors = vErrors;
  return errors === 0;
}
export {
  presentation_validator_default as default,
  validate
};
