/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ let zfe, Kfe;
function Pfe() {
  return { geminiUrl: zfe, vertexUrl: Kfe };
}
function Ofe(x, t, e, n) {
  var a, s;
  if (!x?.baseUrl) {
    const c = Pfe();
    return t
      ? (a = c.vertexUrl) !== null && a !== void 0
        ? a
        : e
      : (s = c.geminiUrl) !== null && s !== void 0
        ? s
        : n;
  }
  return x.baseUrl;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class Mr {}
function k0(x, t) {
  const e = /\{([^}]+)\}/g;
  return x.replace(e, (n, a) => {
    if (Object.prototype.hasOwnProperty.call(t, a)) {
      const s = t[a];
      return s != null ? String(s) : "";
    } else throw new Error(`Key '${a}' not found in valueMap.`);
  });
}
function N(x, t, e) {
  for (let s = 0; s < t.length - 1; s++) {
    const c = t[s];
    if (c.endsWith("[]")) {
      const i = c.slice(0, -2);
      if (!(i in x))
        if (Array.isArray(e))
          x[i] = Array.from({ length: e.length }, () => ({}));
        else throw new Error(`Value must be a list given an array path ${c}`);
      if (Array.isArray(x[i])) {
        const r = x[i];
        if (Array.isArray(e))
          for (let d = 0; d < r.length; d++) {
            const h = r[d];
            N(h, t.slice(s + 1), e[d]);
          }
        else for (const d of r) N(d, t.slice(s + 1), e);
      }
      return;
    } else if (c.endsWith("[0]")) {
      const i = c.slice(0, -3);
      i in x || (x[i] = [{}]);
      const r = x[i];
      N(r[0], t.slice(s + 1), e);
      return;
    }
    ((!x[c] || typeof x[c] != "object") && (x[c] = {}), (x = x[c]));
  }
  const n = t[t.length - 1],
    a = x[n];
  if (a !== void 0) {
    if (!e || (typeof e == "object" && Object.keys(e).length === 0) || e === a)
      return;
    if (
      typeof a == "object" &&
      typeof e == "object" &&
      a !== null &&
      e !== null
    )
      Object.assign(a, e);
    else throw new Error(`Cannot set value for an existing key. Key: ${n}`);
  } else
    n === "_self" && typeof e == "object" && e !== null && !Array.isArray(e)
      ? Object.assign(x, e)
      : (x[n] = e);
}
function Z(x, t, e = void 0) {
  try {
    if (t.length === 1 && t[0] === "_self") return x;
    for (let n = 0; n < t.length; n++) {
      if (typeof x != "object" || x === null) return e;
      const a = t[n];
      if (a.endsWith("[]")) {
        const s = a.slice(0, -2);
        if (s in x) {
          const c = x[s];
          return Array.isArray(c) ? c.map((i) => Z(i, t.slice(n + 1), e)) : e;
        } else return e;
      } else x = x[a];
    }
    return x;
  } catch (n) {
    if (n instanceof TypeError) return e;
    throw n;
  }
}
function Dfe(x, t) {
  for (const [e, n] of Object.entries(t)) {
    const a = e.split("."),
      s = n.split("."),
      c = new Set();
    let i = -1;
    for (let r = 0; r < a.length; r++)
      if (a[r] === "*") {
        i = r;
        break;
      }
    if (i !== -1 && s.length > i)
      for (let r = i; r < s.length; r++) {
        const d = s[r];
        d !== "*" && !d.endsWith("[]") && !d.endsWith("[0]") && c.add(d);
      }
    HQ(x, a, s, 0, c);
  }
}
function HQ(x, t, e, n, a) {
  if (n >= t.length || typeof x != "object" || x === null) return;
  const s = t[n];
  if (s.endsWith("[]")) {
    const c = s.slice(0, -2),
      i = x;
    if (c in i && Array.isArray(i[c]))
      for (const r of i[c]) HQ(r, t, e, n + 1, a);
  } else if (s === "*") {
    if (typeof x == "object" && x !== null && !Array.isArray(x)) {
      const c = x,
        i = Object.keys(c).filter((d) => !d.startsWith("_") && !a.has(d)),
        r = {};
      for (const d of i) r[d] = c[d];
      for (const [d, h] of Object.entries(r)) {
        const b = [];
        for (const I of e.slice(n)) I === "*" ? b.push(d) : b.push(I);
        N(c, b, h);
      }
      for (const d of i) delete c[d];
    }
  } else {
    const c = x;
    s in c && HQ(c[s], t, e, n + 1, a);
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function J8(x) {
  if (typeof x != "string") throw new Error("fromImageBytes must be a string");
  return x;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function qfe(x) {
  const t = {},
    e = Z(x, ["operationName"]);
  e != null && N(t, ["operationName"], e);
  const n = Z(x, ["resourceName"]);
  return (n != null && N(t, ["_url", "resourceName"], n), t);
}
function $fe(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["name"], e);
  const n = Z(x, ["metadata"]);
  n != null && N(t, ["metadata"], n);
  const a = Z(x, ["done"]);
  a != null && N(t, ["done"], a);
  const s = Z(x, ["error"]);
  s != null && N(t, ["error"], s);
  const c = Z(x, ["response", "generateVideoResponse"]);
  return (c != null && N(t, ["response"], tGe(c)), t);
}
function eGe(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["name"], e);
  const n = Z(x, ["metadata"]);
  n != null && N(t, ["metadata"], n);
  const a = Z(x, ["done"]);
  a != null && N(t, ["done"], a);
  const s = Z(x, ["error"]);
  s != null && N(t, ["error"], s);
  const c = Z(x, ["response"]);
  return (c != null && N(t, ["response"], xGe(c)), t);
}
function tGe(x) {
  const t = {},
    e = Z(x, ["generatedSamples"]);
  if (e != null) {
    let s = e;
    (Array.isArray(s) && (s = s.map((c) => nGe(c))),
      N(t, ["generatedVideos"], s));
  }
  const n = Z(x, ["raiMediaFilteredCount"]);
  n != null && N(t, ["raiMediaFilteredCount"], n);
  const a = Z(x, ["raiMediaFilteredReasons"]);
  return (a != null && N(t, ["raiMediaFilteredReasons"], a), t);
}
function xGe(x) {
  const t = {},
    e = Z(x, ["videos"]);
  if (e != null) {
    let s = e;
    (Array.isArray(s) && (s = s.map((c) => aGe(c))),
      N(t, ["generatedVideos"], s));
  }
  const n = Z(x, ["raiMediaFilteredCount"]);
  n != null && N(t, ["raiMediaFilteredCount"], n);
  const a = Z(x, ["raiMediaFilteredReasons"]);
  return (a != null && N(t, ["raiMediaFilteredReasons"], a), t);
}
function nGe(x) {
  const t = {},
    e = Z(x, ["video"]);
  return (e != null && N(t, ["video"], rGe(e)), t);
}
function aGe(x) {
  const t = {},
    e = Z(x, ["_self"]);
  return (e != null && N(t, ["video"], dGe(e)), t);
}
function sGe(x) {
  const t = {},
    e = Z(x, ["operationName"]);
  return (e != null && N(t, ["_url", "operationName"], e), t);
}
function lGe(x) {
  const t = {},
    e = Z(x, ["operationName"]);
  return (e != null && N(t, ["_url", "operationName"], e), t);
}
function cGe(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["name"], e);
  const n = Z(x, ["metadata"]);
  n != null && N(t, ["metadata"], n);
  const a = Z(x, ["done"]);
  a != null && N(t, ["done"], a);
  const s = Z(x, ["error"]);
  s != null && N(t, ["error"], s);
  const c = Z(x, ["response"]);
  return (c != null && N(t, ["response"], iGe(c)), t);
}
function iGe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["parent"]);
  n != null && N(t, ["parent"], n);
  const a = Z(x, ["documentName"]);
  return (a != null && N(t, ["documentName"], a), t);
}
function Axe(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["name"], e);
  const n = Z(x, ["metadata"]);
  n != null && N(t, ["metadata"], n);
  const a = Z(x, ["done"]);
  a != null && N(t, ["done"], a);
  const s = Z(x, ["error"]);
  s != null && N(t, ["error"], s);
  const c = Z(x, ["response"]);
  return (c != null && N(t, ["response"], oGe(c)), t);
}
function oGe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["parent"]);
  n != null && N(t, ["parent"], n);
  const a = Z(x, ["documentName"]);
  return (a != null && N(t, ["documentName"], a), t);
}
function rGe(x) {
  const t = {},
    e = Z(x, ["uri"]);
  e != null && N(t, ["uri"], e);
  const n = Z(x, ["encodedVideo"]);
  n != null && N(t, ["videoBytes"], J8(n));
  const a = Z(x, ["encoding"]);
  return (a != null && N(t, ["mimeType"], a), t);
}
function dGe(x) {
  const t = {},
    e = Z(x, ["gcsUri"]);
  e != null && N(t, ["uri"], e);
  const n = Z(x, ["bytesBase64Encoded"]);
  n != null && N(t, ["videoBytes"], J8(n));
  const a = Z(x, ["mimeType"]);
  return (a != null && N(t, ["mimeType"], a), t);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ var Pj;
(function (x) {
  ((x.LANGUAGE_UNSPECIFIED = "LANGUAGE_UNSPECIFIED"), (x.PYTHON = "PYTHON"));
})(Pj || (Pj = {}));
var Oj;
(function (x) {
  ((x.OUTCOME_UNSPECIFIED = "OUTCOME_UNSPECIFIED"),
    (x.OUTCOME_OK = "OUTCOME_OK"),
    (x.OUTCOME_FAILED = "OUTCOME_FAILED"),
    (x.OUTCOME_DEADLINE_EXCEEDED = "OUTCOME_DEADLINE_EXCEEDED"));
})(Oj || (Oj = {}));
var o3;
(function (x) {
  ((x.SCHEDULING_UNSPECIFIED = "SCHEDULING_UNSPECIFIED"),
    (x.SILENT = "SILENT"),
    (x.WHEN_IDLE = "WHEN_IDLE"),
    (x.INTERRUPT = "INTERRUPT"));
})(o3 || (o3 = {}));
var Od;
(function (x) {
  ((x.TYPE_UNSPECIFIED = "TYPE_UNSPECIFIED"),
    (x.STRING = "STRING"),
    (x.NUMBER = "NUMBER"),
    (x.INTEGER = "INTEGER"),
    (x.BOOLEAN = "BOOLEAN"),
    (x.ARRAY = "ARRAY"),
    (x.OBJECT = "OBJECT"),
    (x.NULL = "NULL"));
})(Od || (Od = {}));
var Dj;
(function (x) {
  ((x.ENVIRONMENT_UNSPECIFIED = "ENVIRONMENT_UNSPECIFIED"),
    (x.ENVIRONMENT_BROWSER = "ENVIRONMENT_BROWSER"));
})(Dj || (Dj = {}));
var qj;
(function (x) {
  ((x.AUTH_TYPE_UNSPECIFIED = "AUTH_TYPE_UNSPECIFIED"),
    (x.NO_AUTH = "NO_AUTH"),
    (x.API_KEY_AUTH = "API_KEY_AUTH"),
    (x.HTTP_BASIC_AUTH = "HTTP_BASIC_AUTH"),
    (x.GOOGLE_SERVICE_ACCOUNT_AUTH = "GOOGLE_SERVICE_ACCOUNT_AUTH"),
    (x.OAUTH = "OAUTH"),
    (x.OIDC_AUTH = "OIDC_AUTH"));
})(qj || (qj = {}));
var $j;
(function (x) {
  ((x.HTTP_IN_UNSPECIFIED = "HTTP_IN_UNSPECIFIED"),
    (x.HTTP_IN_QUERY = "HTTP_IN_QUERY"),
    (x.HTTP_IN_HEADER = "HTTP_IN_HEADER"),
    (x.HTTP_IN_PATH = "HTTP_IN_PATH"),
    (x.HTTP_IN_BODY = "HTTP_IN_BODY"),
    (x.HTTP_IN_COOKIE = "HTTP_IN_COOKIE"));
})($j || ($j = {}));
var eB;
(function (x) {
  ((x.API_SPEC_UNSPECIFIED = "API_SPEC_UNSPECIFIED"),
    (x.SIMPLE_SEARCH = "SIMPLE_SEARCH"),
    (x.ELASTIC_SEARCH = "ELASTIC_SEARCH"));
})(eB || (eB = {}));
var tB;
(function (x) {
  ((x.PHISH_BLOCK_THRESHOLD_UNSPECIFIED = "PHISH_BLOCK_THRESHOLD_UNSPECIFIED"),
    (x.BLOCK_LOW_AND_ABOVE = "BLOCK_LOW_AND_ABOVE"),
    (x.BLOCK_MEDIUM_AND_ABOVE = "BLOCK_MEDIUM_AND_ABOVE"),
    (x.BLOCK_HIGH_AND_ABOVE = "BLOCK_HIGH_AND_ABOVE"),
    (x.BLOCK_HIGHER_AND_ABOVE = "BLOCK_HIGHER_AND_ABOVE"),
    (x.BLOCK_VERY_HIGH_AND_ABOVE = "BLOCK_VERY_HIGH_AND_ABOVE"),
    (x.BLOCK_ONLY_EXTREMELY_HIGH = "BLOCK_ONLY_EXTREMELY_HIGH"));
})(tB || (tB = {}));
var r3;
(function (x) {
  ((x.UNSPECIFIED = "UNSPECIFIED"),
    (x.BLOCKING = "BLOCKING"),
    (x.NON_BLOCKING = "NON_BLOCKING"));
})(r3 || (r3 = {}));
var xB;
(function (x) {
  ((x.MODE_UNSPECIFIED = "MODE_UNSPECIFIED"),
    (x.MODE_DYNAMIC = "MODE_DYNAMIC"));
})(xB || (xB = {}));
var nB;
(function (x) {
  ((x.MODE_UNSPECIFIED = "MODE_UNSPECIFIED"),
    (x.AUTO = "AUTO"),
    (x.ANY = "ANY"),
    (x.NONE = "NONE"),
    (x.VALIDATED = "VALIDATED"));
})(nB || (nB = {}));
var rg;
(function (x) {
  ((x.THINKING_LEVEL_UNSPECIFIED = "THINKING_LEVEL_UNSPECIFIED"),
    (x.MINIMAL = "MINIMAL"),
    (x.LOW = "LOW"),
    (x.MEDIUM = "MEDIUM"),
    (x.HIGH = "HIGH"));
})(rg || (rg = {}));
var aB;
(function (x) {
  ((x.DONT_ALLOW = "DONT_ALLOW"),
    (x.ALLOW_ADULT = "ALLOW_ADULT"),
    (x.ALLOW_ALL = "ALLOW_ALL"));
})(aB || (aB = {}));
var sB;
(function (x) {
  ((x.PROMINENT_PEOPLE_UNSPECIFIED = "PROMINENT_PEOPLE_UNSPECIFIED"),
    (x.ALLOW_PROMINENT_PEOPLE = "ALLOW_PROMINENT_PEOPLE"),
    (x.BLOCK_PROMINENT_PEOPLE = "BLOCK_PROMINENT_PEOPLE"));
})(sB || (sB = {}));
var lB;
(function (x) {
  ((x.HARM_CATEGORY_UNSPECIFIED = "HARM_CATEGORY_UNSPECIFIED"),
    (x.HARM_CATEGORY_HARASSMENT = "HARM_CATEGORY_HARASSMENT"),
    (x.HARM_CATEGORY_HATE_SPEECH = "HARM_CATEGORY_HATE_SPEECH"),
    (x.HARM_CATEGORY_SEXUALLY_EXPLICIT = "HARM_CATEGORY_SEXUALLY_EXPLICIT"),
    (x.HARM_CATEGORY_DANGEROUS_CONTENT = "HARM_CATEGORY_DANGEROUS_CONTENT"),
    (x.HARM_CATEGORY_CIVIC_INTEGRITY = "HARM_CATEGORY_CIVIC_INTEGRITY"),
    (x.HARM_CATEGORY_IMAGE_HATE = "HARM_CATEGORY_IMAGE_HATE"),
    (x.HARM_CATEGORY_IMAGE_DANGEROUS_CONTENT =
      "HARM_CATEGORY_IMAGE_DANGEROUS_CONTENT"),
    (x.HARM_CATEGORY_IMAGE_HARASSMENT = "HARM_CATEGORY_IMAGE_HARASSMENT"),
    (x.HARM_CATEGORY_IMAGE_SEXUALLY_EXPLICIT =
      "HARM_CATEGORY_IMAGE_SEXUALLY_EXPLICIT"),
    (x.HARM_CATEGORY_JAILBREAK = "HARM_CATEGORY_JAILBREAK"));
})(lB || (lB = {}));
var cB;
(function (x) {
  ((x.HARM_BLOCK_METHOD_UNSPECIFIED = "HARM_BLOCK_METHOD_UNSPECIFIED"),
    (x.SEVERITY = "SEVERITY"),
    (x.PROBABILITY = "PROBABILITY"));
})(cB || (cB = {}));
var iB;
(function (x) {
  ((x.HARM_BLOCK_THRESHOLD_UNSPECIFIED = "HARM_BLOCK_THRESHOLD_UNSPECIFIED"),
    (x.BLOCK_LOW_AND_ABOVE = "BLOCK_LOW_AND_ABOVE"),
    (x.BLOCK_MEDIUM_AND_ABOVE = "BLOCK_MEDIUM_AND_ABOVE"),
    (x.BLOCK_ONLY_HIGH = "BLOCK_ONLY_HIGH"),
    (x.BLOCK_NONE = "BLOCK_NONE"),
    (x.OFF = "OFF"));
})(iB || (iB = {}));
var oB;
(function (x) {
  ((x.FINISH_REASON_UNSPECIFIED = "FINISH_REASON_UNSPECIFIED"),
    (x.STOP = "STOP"),
    (x.MAX_TOKENS = "MAX_TOKENS"),
    (x.SAFETY = "SAFETY"),
    (x.RECITATION = "RECITATION"),
    (x.LANGUAGE = "LANGUAGE"),
    (x.OTHER = "OTHER"),
    (x.BLOCKLIST = "BLOCKLIST"),
    (x.PROHIBITED_CONTENT = "PROHIBITED_CONTENT"),
    (x.SPII = "SPII"),
    (x.MALFORMED_FUNCTION_CALL = "MALFORMED_FUNCTION_CALL"),
    (x.IMAGE_SAFETY = "IMAGE_SAFETY"),
    (x.UNEXPECTED_TOOL_CALL = "UNEXPECTED_TOOL_CALL"),
    (x.IMAGE_PROHIBITED_CONTENT = "IMAGE_PROHIBITED_CONTENT"),
    (x.NO_IMAGE = "NO_IMAGE"),
    (x.IMAGE_RECITATION = "IMAGE_RECITATION"),
    (x.IMAGE_OTHER = "IMAGE_OTHER"));
})(oB || (oB = {}));
var rB;
(function (x) {
  ((x.HARM_PROBABILITY_UNSPECIFIED = "HARM_PROBABILITY_UNSPECIFIED"),
    (x.NEGLIGIBLE = "NEGLIGIBLE"),
    (x.LOW = "LOW"),
    (x.MEDIUM = "MEDIUM"),
    (x.HIGH = "HIGH"));
})(rB || (rB = {}));
var dB;
(function (x) {
  ((x.HARM_SEVERITY_UNSPECIFIED = "HARM_SEVERITY_UNSPECIFIED"),
    (x.HARM_SEVERITY_NEGLIGIBLE = "HARM_SEVERITY_NEGLIGIBLE"),
    (x.HARM_SEVERITY_LOW = "HARM_SEVERITY_LOW"),
    (x.HARM_SEVERITY_MEDIUM = "HARM_SEVERITY_MEDIUM"),
    (x.HARM_SEVERITY_HIGH = "HARM_SEVERITY_HIGH"));
})(dB || (dB = {}));
var uB;
(function (x) {
  ((x.URL_RETRIEVAL_STATUS_UNSPECIFIED = "URL_RETRIEVAL_STATUS_UNSPECIFIED"),
    (x.URL_RETRIEVAL_STATUS_SUCCESS = "URL_RETRIEVAL_STATUS_SUCCESS"),
    (x.URL_RETRIEVAL_STATUS_ERROR = "URL_RETRIEVAL_STATUS_ERROR"),
    (x.URL_RETRIEVAL_STATUS_PAYWALL = "URL_RETRIEVAL_STATUS_PAYWALL"),
    (x.URL_RETRIEVAL_STATUS_UNSAFE = "URL_RETRIEVAL_STATUS_UNSAFE"));
})(uB || (uB = {}));
var hB;
(function (x) {
  ((x.BLOCKED_REASON_UNSPECIFIED = "BLOCKED_REASON_UNSPECIFIED"),
    (x.SAFETY = "SAFETY"),
    (x.OTHER = "OTHER"),
    (x.BLOCKLIST = "BLOCKLIST"),
    (x.PROHIBITED_CONTENT = "PROHIBITED_CONTENT"),
    (x.IMAGE_SAFETY = "IMAGE_SAFETY"),
    (x.MODEL_ARMOR = "MODEL_ARMOR"),
    (x.JAILBREAK = "JAILBREAK"));
})(hB || (hB = {}));
var IB;
(function (x) {
  ((x.TRAFFIC_TYPE_UNSPECIFIED = "TRAFFIC_TYPE_UNSPECIFIED"),
    (x.ON_DEMAND = "ON_DEMAND"),
    (x.ON_DEMAND_PRIORITY = "ON_DEMAND_PRIORITY"),
    (x.ON_DEMAND_FLEX = "ON_DEMAND_FLEX"),
    (x.PROVISIONED_THROUGHPUT = "PROVISIONED_THROUGHPUT"));
})(IB || (IB = {}));
var dg;
(function (x) {
  ((x.MODALITY_UNSPECIFIED = "MODALITY_UNSPECIFIED"),
    (x.TEXT = "TEXT"),
    (x.IMAGE = "IMAGE"),
    (x.AUDIO = "AUDIO"));
})(dg || (dg = {}));
var bB;
(function (x) {
  ((x.MODEL_STAGE_UNSPECIFIED = "MODEL_STAGE_UNSPECIFIED"),
    (x.UNSTABLE_EXPERIMENTAL = "UNSTABLE_EXPERIMENTAL"),
    (x.EXPERIMENTAL = "EXPERIMENTAL"),
    (x.PREVIEW = "PREVIEW"),
    (x.STABLE = "STABLE"),
    (x.LEGACY = "LEGACY"),
    (x.DEPRECATED = "DEPRECATED"),
    (x.RETIRED = "RETIRED"));
})(bB || (bB = {}));
var QQ;
(function (x) {
  ((x.MEDIA_RESOLUTION_UNSPECIFIED = "MEDIA_RESOLUTION_UNSPECIFIED"),
    (x.MEDIA_RESOLUTION_LOW = "MEDIA_RESOLUTION_LOW"),
    (x.MEDIA_RESOLUTION_MEDIUM = "MEDIA_RESOLUTION_MEDIUM"),
    (x.MEDIA_RESOLUTION_HIGH = "MEDIA_RESOLUTION_HIGH"));
})(QQ || (QQ = {}));
var mB;
(function (x) {
  ((x.TUNING_MODE_UNSPECIFIED = "TUNING_MODE_UNSPECIFIED"),
    (x.TUNING_MODE_FULL = "TUNING_MODE_FULL"),
    (x.TUNING_MODE_PEFT_ADAPTER = "TUNING_MODE_PEFT_ADAPTER"));
})(mB || (mB = {}));
var pB;
(function (x) {
  ((x.ADAPTER_SIZE_UNSPECIFIED = "ADAPTER_SIZE_UNSPECIFIED"),
    (x.ADAPTER_SIZE_ONE = "ADAPTER_SIZE_ONE"),
    (x.ADAPTER_SIZE_TWO = "ADAPTER_SIZE_TWO"),
    (x.ADAPTER_SIZE_FOUR = "ADAPTER_SIZE_FOUR"),
    (x.ADAPTER_SIZE_EIGHT = "ADAPTER_SIZE_EIGHT"),
    (x.ADAPTER_SIZE_SIXTEEN = "ADAPTER_SIZE_SIXTEEN"),
    (x.ADAPTER_SIZE_THIRTY_TWO = "ADAPTER_SIZE_THIRTY_TWO"));
})(pB || (pB = {}));
var JQ;
(function (x) {
  ((x.JOB_STATE_UNSPECIFIED = "JOB_STATE_UNSPECIFIED"),
    (x.JOB_STATE_QUEUED = "JOB_STATE_QUEUED"),
    (x.JOB_STATE_PENDING = "JOB_STATE_PENDING"),
    (x.JOB_STATE_RUNNING = "JOB_STATE_RUNNING"),
    (x.JOB_STATE_SUCCEEDED = "JOB_STATE_SUCCEEDED"),
    (x.JOB_STATE_FAILED = "JOB_STATE_FAILED"),
    (x.JOB_STATE_CANCELLING = "JOB_STATE_CANCELLING"),
    (x.JOB_STATE_CANCELLED = "JOB_STATE_CANCELLED"),
    (x.JOB_STATE_PAUSED = "JOB_STATE_PAUSED"),
    (x.JOB_STATE_EXPIRED = "JOB_STATE_EXPIRED"),
    (x.JOB_STATE_UPDATING = "JOB_STATE_UPDATING"),
    (x.JOB_STATE_PARTIALLY_SUCCEEDED = "JOB_STATE_PARTIALLY_SUCCEEDED"));
})(JQ || (JQ = {}));
var fB;
(function (x) {
  ((x.TUNING_JOB_STATE_UNSPECIFIED = "TUNING_JOB_STATE_UNSPECIFIED"),
    (x.TUNING_JOB_STATE_WAITING_FOR_QUOTA =
      "TUNING_JOB_STATE_WAITING_FOR_QUOTA"),
    (x.TUNING_JOB_STATE_PROCESSING_DATASET =
      "TUNING_JOB_STATE_PROCESSING_DATASET"),
    (x.TUNING_JOB_STATE_WAITING_FOR_CAPACITY =
      "TUNING_JOB_STATE_WAITING_FOR_CAPACITY"),
    (x.TUNING_JOB_STATE_TUNING = "TUNING_JOB_STATE_TUNING"),
    (x.TUNING_JOB_STATE_POST_PROCESSING = "TUNING_JOB_STATE_POST_PROCESSING"));
})(fB || (fB = {}));
var GB;
(function (x) {
  ((x.AGGREGATION_METRIC_UNSPECIFIED = "AGGREGATION_METRIC_UNSPECIFIED"),
    (x.AVERAGE = "AVERAGE"),
    (x.MODE = "MODE"),
    (x.STANDARD_DEVIATION = "STANDARD_DEVIATION"),
    (x.VARIANCE = "VARIANCE"),
    (x.MINIMUM = "MINIMUM"),
    (x.MAXIMUM = "MAXIMUM"),
    (x.MEDIAN = "MEDIAN"),
    (x.PERCENTILE_P90 = "PERCENTILE_P90"),
    (x.PERCENTILE_P95 = "PERCENTILE_P95"),
    (x.PERCENTILE_P99 = "PERCENTILE_P99"));
})(GB || (GB = {}));
var gB;
(function (x) {
  ((x.PAIRWISE_CHOICE_UNSPECIFIED = "PAIRWISE_CHOICE_UNSPECIFIED"),
    (x.BASELINE = "BASELINE"),
    (x.CANDIDATE = "CANDIDATE"),
    (x.TIE = "TIE"));
})(gB || (gB = {}));
var ZB;
(function (x) {
  ((x.TUNING_TASK_UNSPECIFIED = "TUNING_TASK_UNSPECIFIED"),
    (x.TUNING_TASK_I2V = "TUNING_TASK_I2V"),
    (x.TUNING_TASK_T2V = "TUNING_TASK_T2V"),
    (x.TUNING_TASK_R2V = "TUNING_TASK_R2V"));
})(ZB || (ZB = {}));
var yB;
(function (x) {
  ((x.STATE_UNSPECIFIED = "STATE_UNSPECIFIED"),
    (x.STATE_PENDING = "STATE_PENDING"),
    (x.STATE_ACTIVE = "STATE_ACTIVE"),
    (x.STATE_FAILED = "STATE_FAILED"));
})(yB || (yB = {}));
var NB;
(function (x) {
  ((x.MEDIA_RESOLUTION_UNSPECIFIED = "MEDIA_RESOLUTION_UNSPECIFIED"),
    (x.MEDIA_RESOLUTION_LOW = "MEDIA_RESOLUTION_LOW"),
    (x.MEDIA_RESOLUTION_MEDIUM = "MEDIA_RESOLUTION_MEDIUM"),
    (x.MEDIA_RESOLUTION_HIGH = "MEDIA_RESOLUTION_HIGH"),
    (x.MEDIA_RESOLUTION_ULTRA_HIGH = "MEDIA_RESOLUTION_ULTRA_HIGH"));
})(NB || (NB = {}));
var WB;
(function (x) {
  ((x.TOOL_TYPE_UNSPECIFIED = "TOOL_TYPE_UNSPECIFIED"),
    (x.GOOGLE_SEARCH_WEB = "GOOGLE_SEARCH_WEB"),
    (x.GOOGLE_SEARCH_IMAGE = "GOOGLE_SEARCH_IMAGE"),
    (x.URL_CONTEXT = "URL_CONTEXT"),
    (x.GOOGLE_MAPS = "GOOGLE_MAPS"),
    (x.FILE_SEARCH = "FILE_SEARCH"));
})(WB || (WB = {}));
var _Q;
(function (x) {
  x.COLLECTION = "COLLECTION";
})(_Q || (_Q = {}));
var wB;
(function (x) {
  ((x.UNSPECIFIED = "unspecified"),
    (x.FLEX = "flex"),
    (x.STANDARD = "standard"),
    (x.PRIORITY = "priority"));
})(wB || (wB = {}));
var VB;
(function (x) {
  ((x.FEATURE_SELECTION_PREFERENCE_UNSPECIFIED =
    "FEATURE_SELECTION_PREFERENCE_UNSPECIFIED"),
    (x.PRIORITIZE_QUALITY = "PRIORITIZE_QUALITY"),
    (x.BALANCED = "BALANCED"),
    (x.PRIORITIZE_COST = "PRIORITIZE_COST"));
})(VB || (VB = {}));
var d3;
(function (x) {
  ((x.PREDICT = "PREDICT"), (x.EMBED_CONTENT = "EMBED_CONTENT"));
})(d3 || (d3 = {}));
var RB;
(function (x) {
  ((x.BLOCK_LOW_AND_ABOVE = "BLOCK_LOW_AND_ABOVE"),
    (x.BLOCK_MEDIUM_AND_ABOVE = "BLOCK_MEDIUM_AND_ABOVE"),
    (x.BLOCK_ONLY_HIGH = "BLOCK_ONLY_HIGH"),
    (x.BLOCK_NONE = "BLOCK_NONE"));
})(RB || (RB = {}));
var vB;
(function (x) {
  ((x.auto = "auto"),
    (x.en = "en"),
    (x.ja = "ja"),
    (x.ko = "ko"),
    (x.hi = "hi"),
    (x.zh = "zh"),
    (x.pt = "pt"),
    (x.es = "es"));
})(vB || (vB = {}));
var XB;
(function (x) {
  ((x.MASK_MODE_DEFAULT = "MASK_MODE_DEFAULT"),
    (x.MASK_MODE_USER_PROVIDED = "MASK_MODE_USER_PROVIDED"),
    (x.MASK_MODE_BACKGROUND = "MASK_MODE_BACKGROUND"),
    (x.MASK_MODE_FOREGROUND = "MASK_MODE_FOREGROUND"),
    (x.MASK_MODE_SEMANTIC = "MASK_MODE_SEMANTIC"));
})(XB || (XB = {}));
var FB;
(function (x) {
  ((x.CONTROL_TYPE_DEFAULT = "CONTROL_TYPE_DEFAULT"),
    (x.CONTROL_TYPE_CANNY = "CONTROL_TYPE_CANNY"),
    (x.CONTROL_TYPE_SCRIBBLE = "CONTROL_TYPE_SCRIBBLE"),
    (x.CONTROL_TYPE_FACE_MESH = "CONTROL_TYPE_FACE_MESH"));
})(FB || (FB = {}));
var EB;
(function (x) {
  ((x.SUBJECT_TYPE_DEFAULT = "SUBJECT_TYPE_DEFAULT"),
    (x.SUBJECT_TYPE_PERSON = "SUBJECT_TYPE_PERSON"),
    (x.SUBJECT_TYPE_ANIMAL = "SUBJECT_TYPE_ANIMAL"),
    (x.SUBJECT_TYPE_PRODUCT = "SUBJECT_TYPE_PRODUCT"));
})(EB || (EB = {}));
var YB;
(function (x) {
  ((x.EDIT_MODE_DEFAULT = "EDIT_MODE_DEFAULT"),
    (x.EDIT_MODE_INPAINT_REMOVAL = "EDIT_MODE_INPAINT_REMOVAL"),
    (x.EDIT_MODE_INPAINT_INSERTION = "EDIT_MODE_INPAINT_INSERTION"),
    (x.EDIT_MODE_OUTPAINT = "EDIT_MODE_OUTPAINT"),
    (x.EDIT_MODE_CONTROLLED_EDITING = "EDIT_MODE_CONTROLLED_EDITING"),
    (x.EDIT_MODE_STYLE = "EDIT_MODE_STYLE"),
    (x.EDIT_MODE_BGSWAP = "EDIT_MODE_BGSWAP"),
    (x.EDIT_MODE_PRODUCT_IMAGE = "EDIT_MODE_PRODUCT_IMAGE"));
})(YB || (YB = {}));
var kB;
(function (x) {
  ((x.FOREGROUND = "FOREGROUND"),
    (x.BACKGROUND = "BACKGROUND"),
    (x.PROMPT = "PROMPT"),
    (x.SEMANTIC = "SEMANTIC"),
    (x.INTERACTIVE = "INTERACTIVE"));
})(kB || (kB = {}));
var AB;
(function (x) {
  ((x.ASSET = "ASSET"), (x.STYLE = "STYLE"));
})(AB || (AB = {}));
var HB;
(function (x) {
  ((x.INSERT = "INSERT"),
    (x.REMOVE = "REMOVE"),
    (x.REMOVE_STATIC = "REMOVE_STATIC"),
    (x.OUTPAINT = "OUTPAINT"));
})(HB || (HB = {}));
var QB;
(function (x) {
  ((x.OPTIMIZED = "OPTIMIZED"), (x.LOSSLESS = "LOSSLESS"));
})(QB || (QB = {}));
var JB;
(function (x) {
  ((x.SUPERVISED_FINE_TUNING = "SUPERVISED_FINE_TUNING"),
    (x.PREFERENCE_TUNING = "PREFERENCE_TUNING"),
    (x.DISTILLATION = "DISTILLATION"));
})(JB || (JB = {}));
var _B;
(function (x) {
  ((x.STATE_UNSPECIFIED = "STATE_UNSPECIFIED"),
    (x.PROCESSING = "PROCESSING"),
    (x.ACTIVE = "ACTIVE"),
    (x.FAILED = "FAILED"));
})(_B || (_B = {}));
var LB;
(function (x) {
  ((x.SOURCE_UNSPECIFIED = "SOURCE_UNSPECIFIED"),
    (x.UPLOADED = "UPLOADED"),
    (x.GENERATED = "GENERATED"),
    (x.REGISTERED = "REGISTERED"));
})(LB || (LB = {}));
var CB;
(function (x) {
  ((x.TURN_COMPLETE_REASON_UNSPECIFIED = "TURN_COMPLETE_REASON_UNSPECIFIED"),
    (x.MALFORMED_FUNCTION_CALL = "MALFORMED_FUNCTION_CALL"),
    (x.RESPONSE_REJECTED = "RESPONSE_REJECTED"),
    (x.NEED_MORE_INPUT = "NEED_MORE_INPUT"));
})(CB || (CB = {}));
var SB;
(function (x) {
  ((x.MODALITY_UNSPECIFIED = "MODALITY_UNSPECIFIED"),
    (x.TEXT = "TEXT"),
    (x.IMAGE = "IMAGE"),
    (x.VIDEO = "VIDEO"),
    (x.AUDIO = "AUDIO"),
    (x.DOCUMENT = "DOCUMENT"));
})(SB || (SB = {}));
var UB;
(function (x) {
  ((x.VAD_SIGNAL_TYPE_UNSPECIFIED = "VAD_SIGNAL_TYPE_UNSPECIFIED"),
    (x.VAD_SIGNAL_TYPE_SOS = "VAD_SIGNAL_TYPE_SOS"),
    (x.VAD_SIGNAL_TYPE_EOS = "VAD_SIGNAL_TYPE_EOS"));
})(UB || (UB = {}));
var TB;
(function (x) {
  ((x.TYPE_UNSPECIFIED = "TYPE_UNSPECIFIED"),
    (x.ACTIVITY_START = "ACTIVITY_START"),
    (x.ACTIVITY_END = "ACTIVITY_END"));
})(TB || (TB = {}));
var LQ;
(function (x) {
  ((x.START_SENSITIVITY_UNSPECIFIED = "START_SENSITIVITY_UNSPECIFIED"),
    (x.START_SENSITIVITY_HIGH = "START_SENSITIVITY_HIGH"),
    (x.START_SENSITIVITY_LOW = "START_SENSITIVITY_LOW"));
})(LQ || (LQ = {}));
var CQ;
(function (x) {
  ((x.END_SENSITIVITY_UNSPECIFIED = "END_SENSITIVITY_UNSPECIFIED"),
    (x.END_SENSITIVITY_HIGH = "END_SENSITIVITY_HIGH"),
    (x.END_SENSITIVITY_LOW = "END_SENSITIVITY_LOW"));
})(CQ || (CQ = {}));
var MB;
(function (x) {
  ((x.ACTIVITY_HANDLING_UNSPECIFIED = "ACTIVITY_HANDLING_UNSPECIFIED"),
    (x.START_OF_ACTIVITY_INTERRUPTS = "START_OF_ACTIVITY_INTERRUPTS"),
    (x.NO_INTERRUPTION = "NO_INTERRUPTION"));
})(MB || (MB = {}));
var jB;
(function (x) {
  ((x.TURN_COVERAGE_UNSPECIFIED = "TURN_COVERAGE_UNSPECIFIED"),
    (x.TURN_INCLUDES_ONLY_ACTIVITY = "TURN_INCLUDES_ONLY_ACTIVITY"),
    (x.TURN_INCLUDES_ALL_INPUT = "TURN_INCLUDES_ALL_INPUT"),
    (x.TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO =
      "TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO"));
})(jB || (jB = {}));
var BB;
(function (x) {
  ((x.SCALE_UNSPECIFIED = "SCALE_UNSPECIFIED"),
    (x.C_MAJOR_A_MINOR = "C_MAJOR_A_MINOR"),
    (x.D_FLAT_MAJOR_B_FLAT_MINOR = "D_FLAT_MAJOR_B_FLAT_MINOR"),
    (x.D_MAJOR_B_MINOR = "D_MAJOR_B_MINOR"),
    (x.E_FLAT_MAJOR_C_MINOR = "E_FLAT_MAJOR_C_MINOR"),
    (x.E_MAJOR_D_FLAT_MINOR = "E_MAJOR_D_FLAT_MINOR"),
    (x.F_MAJOR_D_MINOR = "F_MAJOR_D_MINOR"),
    (x.G_FLAT_MAJOR_E_FLAT_MINOR = "G_FLAT_MAJOR_E_FLAT_MINOR"),
    (x.G_MAJOR_E_MINOR = "G_MAJOR_E_MINOR"),
    (x.A_FLAT_MAJOR_F_MINOR = "A_FLAT_MAJOR_F_MINOR"),
    (x.A_MAJOR_G_FLAT_MINOR = "A_MAJOR_G_FLAT_MINOR"),
    (x.B_FLAT_MAJOR_G_MINOR = "B_FLAT_MAJOR_G_MINOR"),
    (x.B_MAJOR_A_FLAT_MINOR = "B_MAJOR_A_FLAT_MINOR"));
})(BB || (BB = {}));
var zB;
(function (x) {
  ((x.MUSIC_GENERATION_MODE_UNSPECIFIED = "MUSIC_GENERATION_MODE_UNSPECIFIED"),
    (x.QUALITY = "QUALITY"),
    (x.DIVERSITY = "DIVERSITY"),
    (x.VOCALIZATION = "VOCALIZATION"));
})(zB || (zB = {}));
var db;
(function (x) {
  ((x.PLAYBACK_CONTROL_UNSPECIFIED = "PLAYBACK_CONTROL_UNSPECIFIED"),
    (x.PLAY = "PLAY"),
    (x.PAUSE = "PAUSE"),
    (x.STOP = "STOP"),
    (x.RESET_CONTEXT = "RESET_CONTEXT"));
})(db || (db = {}));
class SQ {
  constructor(t) {
    const e = {};
    for (const n of t.headers.entries()) e[n[0]] = n[1];
    ((this.headers = e), (this.responseInternal = t));
  }
  json() {
    return this.responseInternal.json();
  }
}
class Gf {
  get text() {
    var t, e, n, a, s, c, i, r;
    if (
      ((a =
        (n =
          (e =
            (t = this.candidates) === null || t === void 0 ? void 0 : t[0]) ===
            null || e === void 0
            ? void 0
            : e.content) === null || n === void 0
          ? void 0
          : n.parts) === null || a === void 0
        ? void 0
        : a.length) === 0
    )
      return;
    this.candidates &&
      this.candidates.length > 1 &&
      console.warn(
        "there are multiple candidates in the response, returning text from the first one.",
      );
    let d = "",
      h = !1;
    const b = [];
    for (const I of (r =
      (i =
        (c = (s = this.candidates) === null || s === void 0 ? void 0 : s[0]) ===
          null || c === void 0
          ? void 0
          : c.content) === null || i === void 0
        ? void 0
        : i.parts) !== null && r !== void 0
      ? r
      : []) {
      for (const [G, f] of Object.entries(I))
        G !== "text" &&
          G !== "thought" &&
          G !== "thoughtSignature" &&
          (f !== null || f !== void 0) &&
          b.push(G);
      if (typeof I.text == "string") {
        if (typeof I.thought == "boolean" && I.thought) continue;
        ((h = !0), (d += I.text));
      }
    }
    return (
      b.length > 0 &&
        console.warn(
          `there are non-text parts ${b} in the response, returning concatenation of all text parts. Please refer to the non text parts for a full response from model.`,
        ),
      h ? d : void 0
    );
  }
  get data() {
    var t, e, n, a, s, c, i, r;
    if (
      ((a =
        (n =
          (e =
            (t = this.candidates) === null || t === void 0 ? void 0 : t[0]) ===
            null || e === void 0
            ? void 0
            : e.content) === null || n === void 0
          ? void 0
          : n.parts) === null || a === void 0
        ? void 0
        : a.length) === 0
    )
      return;
    this.candidates &&
      this.candidates.length > 1 &&
      console.warn(
        "there are multiple candidates in the response, returning data from the first one.",
      );
    let d = "";
    const h = [];
    for (const b of (r =
      (i =
        (c = (s = this.candidates) === null || s === void 0 ? void 0 : s[0]) ===
          null || c === void 0
          ? void 0
          : c.content) === null || i === void 0
        ? void 0
        : i.parts) !== null && r !== void 0
      ? r
      : []) {
      for (const [I, G] of Object.entries(b))
        I !== "inlineData" && (G !== null || G !== void 0) && h.push(I);
      b.inlineData &&
        typeof b.inlineData.data == "string" &&
        (d += atob(b.inlineData.data));
    }
    return (
      h.length > 0 &&
        console.warn(
          `there are non-data parts ${h} in the response, returning concatenation of all data parts. Please refer to the non data parts for a full response from model.`,
        ),
      d.length > 0 ? btoa(d) : void 0
    );
  }
  get functionCalls() {
    var t, e, n, a, s, c, i, r;
    if (
      ((a =
        (n =
          (e =
            (t = this.candidates) === null || t === void 0 ? void 0 : t[0]) ===
            null || e === void 0
            ? void 0
            : e.content) === null || n === void 0
          ? void 0
          : n.parts) === null || a === void 0
        ? void 0
        : a.length) === 0
    )
      return;
    this.candidates &&
      this.candidates.length > 1 &&
      console.warn(
        "there are multiple candidates in the response, returning function calls from the first one.",
      );
    const d =
      (r =
        (i =
          (c =
            (s = this.candidates) === null || s === void 0 ? void 0 : s[0]) ===
            null || c === void 0
            ? void 0
            : c.content) === null || i === void 0
          ? void 0
          : i.parts) === null || r === void 0
        ? void 0
        : r
            .filter((h) => h.functionCall)
            .map((h) => h.functionCall)
            .filter((h) => h !== void 0);
    if (d?.length !== 0) return d;
  }
  get executableCode() {
    var t, e, n, a, s, c, i, r, d;
    if (
      ((a =
        (n =
          (e =
            (t = this.candidates) === null || t === void 0 ? void 0 : t[0]) ===
            null || e === void 0
            ? void 0
            : e.content) === null || n === void 0
          ? void 0
          : n.parts) === null || a === void 0
        ? void 0
        : a.length) === 0
    )
      return;
    this.candidates &&
      this.candidates.length > 1 &&
      console.warn(
        "there are multiple candidates in the response, returning executable code from the first one.",
      );
    const h =
      (r =
        (i =
          (c =
            (s = this.candidates) === null || s === void 0 ? void 0 : s[0]) ===
            null || c === void 0
            ? void 0
            : c.content) === null || i === void 0
          ? void 0
          : i.parts) === null || r === void 0
        ? void 0
        : r
            .filter((b) => b.executableCode)
            .map((b) => b.executableCode)
            .filter((b) => b !== void 0);
    if (h?.length !== 0)
      return (d = h?.[0]) === null || d === void 0 ? void 0 : d.code;
  }
  get codeExecutionResult() {
    var t, e, n, a, s, c, i, r, d;
    if (
      ((a =
        (n =
          (e =
            (t = this.candidates) === null || t === void 0 ? void 0 : t[0]) ===
            null || e === void 0
            ? void 0
            : e.content) === null || n === void 0
          ? void 0
          : n.parts) === null || a === void 0
        ? void 0
        : a.length) === 0
    )
      return;
    this.candidates &&
      this.candidates.length > 1 &&
      console.warn(
        "there are multiple candidates in the response, returning code execution result from the first one.",
      );
    const h =
      (r =
        (i =
          (c =
            (s = this.candidates) === null || s === void 0 ? void 0 : s[0]) ===
            null || c === void 0
            ? void 0
            : c.content) === null || i === void 0
          ? void 0
          : i.parts) === null || r === void 0
        ? void 0
        : r
            .filter((b) => b.codeExecutionResult)
            .map((b) => b.codeExecutionResult)
            .filter((b) => b !== void 0);
    if (h?.length !== 0)
      return (d = h?.[0]) === null || d === void 0 ? void 0 : d.output;
  }
}
class KB {}
class PB {}
class uGe {}
class hGe {}
class IGe {}
class bGe {}
class OB {}
class DB {}
class qB {}
class mGe {}
class u3 {
  _fromAPIResponse({ apiResponse: t, _isVertexAI: e }) {
    const n = new u3();
    let a;
    const s = t;
    return (e ? (a = eGe(s)) : (a = $fe(s)), Object.assign(n, a), n);
  }
}
class $B {}
class ez {}
class tz {}
class xz {}
class pGe {}
class fGe {}
class GGe {}
class _8 {
  _fromAPIResponse({ apiResponse: t, _isVertexAI: e }) {
    const n = new _8(),
      s = cGe(t);
    return (Object.assign(n, s), n);
  }
}
class gGe {}
class ZGe {}
class yGe {}
class NGe {}
class nz {}
class WGe {
  get text() {
    var t, e, n;
    let a = "",
      s = !1;
    const c = [];
    for (const i of (n =
      (e =
        (t = this.serverContent) === null || t === void 0
          ? void 0
          : t.modelTurn) === null || e === void 0
        ? void 0
        : e.parts) !== null && n !== void 0
      ? n
      : []) {
      for (const [r, d] of Object.entries(i))
        r !== "text" && r !== "thought" && d !== null && c.push(r);
      if (typeof i.text == "string") {
        if (typeof i.thought == "boolean" && i.thought) continue;
        ((s = !0), (a += i.text));
      }
    }
    return (
      c.length > 0 &&
        console.warn(
          `there are non-text parts ${c} in the response, returning concatenation of all text parts. Please refer to the non text parts for a full response from model.`,
        ),
      s ? a : void 0
    );
  }
  get data() {
    var t, e, n;
    let a = "";
    const s = [];
    for (const c of (n =
      (e =
        (t = this.serverContent) === null || t === void 0
          ? void 0
          : t.modelTurn) === null || e === void 0
        ? void 0
        : e.parts) !== null && n !== void 0
      ? n
      : []) {
      for (const [i, r] of Object.entries(c))
        i !== "inlineData" && r !== null && s.push(i);
      c.inlineData &&
        typeof c.inlineData.data == "string" &&
        (a += atob(c.inlineData.data));
    }
    return (
      s.length > 0 &&
        console.warn(
          `there are non-data parts ${s} in the response, returning concatenation of all data parts. Please refer to the non data parts for a full response from model.`,
        ),
      a.length > 0 ? btoa(a) : void 0
    );
  }
}
class wGe {
  get audioChunk() {
    if (
      this.serverContent &&
      this.serverContent.audioChunks &&
      this.serverContent.audioChunks.length > 0
    )
      return this.serverContent.audioChunks[0];
  }
}
class L8 {
  _fromAPIResponse({ apiResponse: t, _isVertexAI: e }) {
    const n = new L8(),
      s = Axe(t);
    return (Object.assign(n, s), n);
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function tn(x, t) {
  if (!t || typeof t != "string")
    throw new Error("model is required and must be a string");
  if (t.includes("..") || t.includes("?") || t.includes("&"))
    throw new Error("invalid model parameter");
  if (x.isVertexAI()) {
    if (
      t.startsWith("publishers/") ||
      t.startsWith("projects/") ||
      t.startsWith("models/")
    )
      return t;
    if (t.indexOf("/") >= 0) {
      const e = t.split("/", 2);
      return `publishers/${e[0]}/models/${e[1]}`;
    } else return `publishers/google/models/${t}`;
  } else
    return t.startsWith("models/") || t.startsWith("tunedModels/")
      ? t
      : `models/${t}`;
}
function Hxe(x, t) {
  const e = tn(x, t);
  return e
    ? e.startsWith("publishers/") && x.isVertexAI()
      ? `projects/${x.getProject()}/locations/${x.getLocation()}/${e}`
      : e.startsWith("models/") && x.isVertexAI()
        ? `projects/${x.getProject()}/locations/${x.getLocation()}/publishers/google/${e}`
        : e
    : "";
}
function Qxe(x) {
  return Array.isArray(x) ? x.map((t) => h3(t)) : [h3(x)];
}
function h3(x) {
  if (typeof x == "object" && x !== null) return x;
  throw new Error(
    `Could not parse input as Blob. Unsupported blob type: ${typeof x}`,
  );
}
function Jxe(x) {
  const t = h3(x);
  if (t.mimeType && t.mimeType.startsWith("image/")) return t;
  throw new Error(`Unsupported mime type: ${t.mimeType}`);
}
function _xe(x) {
  const t = h3(x);
  if (t.mimeType && t.mimeType.startsWith("audio/")) return t;
  throw new Error(`Unsupported mime type: ${t.mimeType}`);
}
function az(x) {
  if (x == null) throw new Error("PartUnion is required");
  if (typeof x == "object") return x;
  if (typeof x == "string") return { text: x };
  throw new Error(`Unsupported part type: ${typeof x}`);
}
function Lxe(x) {
  if (x == null || (Array.isArray(x) && x.length === 0))
    throw new Error("PartListUnion is required");
  return Array.isArray(x) ? x.map((t) => az(t)) : [az(x)];
}
function UQ(x) {
  return (
    x != null && typeof x == "object" && "parts" in x && Array.isArray(x.parts)
  );
}
function sz(x) {
  return x != null && typeof x == "object" && "functionCall" in x;
}
function lz(x) {
  return x != null && typeof x == "object" && "functionResponse" in x;
}
function Vs(x) {
  if (x == null) throw new Error("ContentUnion is required");
  return UQ(x) ? x : { role: "user", parts: Lxe(x) };
}
function C8(x, t) {
  if (!t) return [];
  if (x.isVertexAI() && Array.isArray(t))
    return t.flatMap((e) => {
      const n = Vs(e);
      return n.parts && n.parts.length > 0 && n.parts[0].text !== void 0
        ? [n.parts[0].text]
        : [];
    });
  if (x.isVertexAI()) {
    const e = Vs(t);
    return e.parts && e.parts.length > 0 && e.parts[0].text !== void 0
      ? [e.parts[0].text]
      : [];
  }
  return Array.isArray(t) ? t.map((e) => Vs(e)) : [Vs(t)];
}
function F2(x) {
  if (x == null || (Array.isArray(x) && x.length === 0))
    throw new Error("contents are required");
  if (!Array.isArray(x)) {
    if (sz(x) || lz(x))
      throw new Error(
        "To specify functionCall or functionResponse parts, please wrap them in a Content object, specifying the role for them",
      );
    return [Vs(x)];
  }
  const t = [],
    e = [],
    n = UQ(x[0]);
  for (const a of x) {
    const s = UQ(a);
    if (s != n)
      throw new Error(
        "Mixing Content and Parts is not supported, please group the parts into a the appropriate Content objects and specify the roles for them",
      );
    if (s) t.push(a);
    else {
      if (sz(a) || lz(a))
        throw new Error(
          "To specify functionCall or functionResponse parts, please wrap them, and any other parts, in Content objects as appropriate, specifying the role for them",
        );
      e.push(a);
    }
  }
  return (n || t.push({ role: "user", parts: Lxe(e) }), t);
}
function VGe(x, t) {
  x.includes("null") && (t.nullable = !0);
  const e = x.filter((n) => n !== "null");
  if (e.length === 1)
    t.type = Object.values(Od).includes(e[0].toUpperCase())
      ? e[0].toUpperCase()
      : Od.TYPE_UNSPECIFIED;
  else {
    t.anyOf = [];
    for (const n of e)
      t.anyOf.push({
        type: Object.values(Od).includes(n.toUpperCase())
          ? n.toUpperCase()
          : Od.TYPE_UNSPECIFIED,
      });
  }
}
function Ab(x) {
  const t = {},
    e = ["items"],
    n = ["anyOf"],
    a = ["properties"];
  if (x.type && x.anyOf)
    throw new Error("type and anyOf cannot be both populated.");
  const s = x.anyOf;
  (s != null &&
    s.length == 2 &&
    (s[0].type === "null"
      ? ((t.nullable = !0), (x = s[1]))
      : s[1].type === "null" && ((t.nullable = !0), (x = s[0]))),
    x.type instanceof Array && VGe(x.type, t));
  for (const [c, i] of Object.entries(x))
    if (i != null)
      if (c == "type") {
        if (i === "null")
          throw new Error(
            "type: null can not be the only possible type for the field.",
          );
        if (i instanceof Array) continue;
        t.type = Object.values(Od).includes(i.toUpperCase())
          ? i.toUpperCase()
          : Od.TYPE_UNSPECIFIED;
      } else if (e.includes(c)) t[c] = Ab(i);
      else if (n.includes(c)) {
        const r = [];
        for (const d of i) {
          if (d.type == "null") {
            t.nullable = !0;
            continue;
          }
          r.push(Ab(d));
        }
        t[c] = r;
      } else if (a.includes(c)) {
        const r = {};
        for (const [d, h] of Object.entries(i)) r[d] = Ab(h);
        t[c] = r;
      } else {
        if (c === "additionalProperties") continue;
        t[c] = i;
      }
  return t;
}
function S8(x) {
  return Ab(x);
}
function U8(x) {
  if (typeof x == "object") return x;
  if (typeof x == "string")
    return { voiceConfig: { prebuiltVoiceConfig: { voiceName: x } } };
  throw new Error(`Unsupported speechConfig type: ${typeof x}`);
}
function T8(x) {
  if ("multiSpeakerVoiceConfig" in x)
    throw new Error(
      "multiSpeakerVoiceConfig is not supported in the live API.",
    );
  return x;
}
function Um(x) {
  if (x.functionDeclarations)
    for (const t of x.functionDeclarations)
      (t.parameters &&
        (Object.keys(t.parameters).includes("$schema")
          ? t.parametersJsonSchema ||
            ((t.parametersJsonSchema = t.parameters), delete t.parameters)
          : (t.parameters = Ab(t.parameters))),
        t.response &&
          (Object.keys(t.response).includes("$schema")
            ? t.responseJsonSchema ||
              ((t.responseJsonSchema = t.response), delete t.response)
            : (t.response = Ab(t.response))));
  return x;
}
function Tm(x) {
  if (x == null) throw new Error("tools is required");
  if (!Array.isArray(x))
    throw new Error("tools is required and must be an array of Tools");
  const t = [];
  for (const e of x) t.push(e);
  return t;
}
function RGe(x, t, e, n = 1) {
  const a = !t.startsWith(`${e}/`) && t.split("/").length === n;
  return x.isVertexAI()
    ? t.startsWith("projects/")
      ? t
      : t.startsWith("locations/")
        ? `projects/${x.getProject()}/${t}`
        : t.startsWith(`${e}/`)
          ? `projects/${x.getProject()}/locations/${x.getLocation()}/${t}`
          : a
            ? `projects/${x.getProject()}/locations/${x.getLocation()}/${e}/${t}`
            : t
    : a
      ? `${e}/${t}`
      : t;
}
function jr(x, t) {
  if (typeof t != "string") throw new Error("name must be a string");
  return RGe(x, t, "cachedContents");
}
function Cxe(x) {
  switch (x) {
    case "STATE_UNSPECIFIED":
      return "JOB_STATE_UNSPECIFIED";
    case "CREATING":
      return "JOB_STATE_RUNNING";
    case "ACTIVE":
      return "JOB_STATE_SUCCEEDED";
    case "FAILED":
      return "JOB_STATE_FAILED";
    default:
      return x;
  }
}
function H1(x) {
  return J8(x);
}
function vGe(x) {
  return x != null && typeof x == "object" && "name" in x;
}
function XGe(x) {
  return x != null && typeof x == "object" && "video" in x;
}
function FGe(x) {
  return x != null && typeof x == "object" && "uri" in x;
}
function Sxe(x) {
  var t;
  let e;
  if (
    (vGe(x) && (e = x.name),
    !(FGe(x) && ((e = x.uri), e === void 0)) &&
      !(
        XGe(x) &&
        ((e = (t = x.video) === null || t === void 0 ? void 0 : t.uri),
        e === void 0)
      ))
  ) {
    if ((typeof x == "string" && (e = x), e === void 0))
      throw new Error("Could not extract file name from the provided input.");
    if (e.startsWith("https://")) {
      const a = e.split("files/")[1].match(/[a-z0-9]+/);
      if (a === null)
        throw new Error(`Could not extract file name from URI ${e}`);
      e = a[0];
    } else e.startsWith("files/") && (e = e.split("files/")[1]);
    return e;
  }
}
function Uxe(x, t) {
  let e;
  return (
    x.isVertexAI()
      ? (e = t ? "publishers/google/models" : "models")
      : (e = t ? "models" : "tunedModels"),
    e
  );
}
function Txe(x) {
  for (const t of ["models", "tunedModels", "publisherModels"])
    if (EGe(x, t)) return x[t];
  return [];
}
function EGe(x, t) {
  return x !== null && typeof x == "object" && t in x;
}
function YGe(x, t = {}) {
  const e = x,
    n = {
      name: e.name,
      description: e.description,
      parametersJsonSchema: e.inputSchema,
    };
  return (
    e.outputSchema && (n.responseJsonSchema = e.outputSchema),
    t.behavior && (n.behavior = t.behavior),
    { functionDeclarations: [n] }
  );
}
function kGe(x, t = {}) {
  const e = [],
    n = new Set();
  for (const a of x) {
    const s = a.name;
    if (n.has(s))
      throw new Error(
        `Duplicate function name ${s} found in MCP tools. Please ensure function names are unique.`,
      );
    n.add(s);
    const c = YGe(a, t);
    c.functionDeclarations && e.push(...c.functionDeclarations);
  }
  return { functionDeclarations: e };
}
function Mxe(x, t) {
  let e;
  if (typeof t == "string")
    if (x.isVertexAI())
      if (t.startsWith("gs://")) e = { format: "jsonl", gcsUri: [t] };
      else if (t.startsWith("bq://"))
        e = { format: "bigquery", bigqueryUri: t };
      else throw new Error(`Unsupported string source for Vertex AI: ${t}`);
    else if (t.startsWith("files/")) e = { fileName: t };
    else throw new Error(`Unsupported string source for Gemini API: ${t}`);
  else if (Array.isArray(t)) {
    if (x.isVertexAI())
      throw new Error("InlinedRequest[] is not supported in Vertex AI.");
    e = { inlinedRequests: t };
  } else e = t;
  const n = [e.gcsUri, e.bigqueryUri].filter(Boolean).length,
    a = [e.inlinedRequests, e.fileName].filter(Boolean).length;
  if (x.isVertexAI()) {
    if (a > 0 || n !== 1)
      throw new Error(
        "Exactly one of `gcsUri` or `bigqueryUri` must be set for Vertex AI.",
      );
  } else if (n > 0 || a !== 1)
    throw new Error(
      "Exactly one of `inlinedRequests`, `fileName`, must be set for Gemini API.",
    );
  return e;
}
function AGe(x) {
  if (typeof x != "string") return x;
  const t = x;
  if (t.startsWith("gs://")) return { format: "jsonl", gcsUri: t };
  if (t.startsWith("bq://")) return { format: "bigquery", bigqueryUri: t };
  throw new Error(`Unsupported destination: ${t}`);
}
function jxe(x) {
  if (typeof x != "object" || x === null) return {};
  const t = x,
    e = t.inlinedResponses;
  if (typeof e != "object" || e === null) return x;
  const a = e.inlinedResponses;
  if (!Array.isArray(a) || a.length === 0) return x;
  let s = !1;
  for (const c of a) {
    if (typeof c != "object" || c === null) continue;
    const r = c.response;
    if (typeof r != "object" || r === null) continue;
    if (r.embedding !== void 0) {
      s = !0;
      break;
    }
  }
  return (
    s &&
      ((t.inlinedEmbedContentResponses = t.inlinedResponses),
      delete t.inlinedResponses),
    x
  );
}
function Mm(x, t) {
  const e = t;
  if (!x.isVertexAI()) {
    if (/batches\/[^/]+$/.test(e)) return e.split("/").pop();
    throw new Error(`Invalid batch job name: ${e}.`);
  }
  if (/^projects\/[^/]+\/locations\/[^/]+\/batchPredictionJobs\/[^/]+$/.test(e))
    return e.split("/").pop();
  if (/^\d+$/.test(e)) return e;
  throw new Error(`Invalid batch job name: ${e}.`);
}
function Bxe(x) {
  const t = x;
  return t === "BATCH_STATE_UNSPECIFIED"
    ? "JOB_STATE_UNSPECIFIED"
    : t === "BATCH_STATE_PENDING"
      ? "JOB_STATE_PENDING"
      : t === "BATCH_STATE_RUNNING"
        ? "JOB_STATE_RUNNING"
        : t === "BATCH_STATE_SUCCEEDED"
          ? "JOB_STATE_SUCCEEDED"
          : t === "BATCH_STATE_FAILED"
            ? "JOB_STATE_FAILED"
            : t === "BATCH_STATE_CANCELLED"
              ? "JOB_STATE_CANCELLED"
              : t === "BATCH_STATE_EXPIRED"
                ? "JOB_STATE_EXPIRED"
                : t;
}
function HGe(x) {
  return (
    (x.includes("gemini") && x !== "gemini-embedding-001") || x.includes("maas")
  );
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function QGe(x) {
  const t = {},
    e = Z(x, ["apiKey"]);
  if ((e != null && N(t, ["apiKey"], e), Z(x, ["apiKeyConfig"]) !== void 0))
    throw new Error("apiKeyConfig parameter is not supported in Gemini API.");
  if (Z(x, ["authType"]) !== void 0)
    throw new Error("authType parameter is not supported in Gemini API.");
  if (Z(x, ["googleServiceAccountConfig"]) !== void 0)
    throw new Error(
      "googleServiceAccountConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["httpBasicAuthConfig"]) !== void 0)
    throw new Error(
      "httpBasicAuthConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["oauthConfig"]) !== void 0)
    throw new Error("oauthConfig parameter is not supported in Gemini API.");
  if (Z(x, ["oidcConfig"]) !== void 0)
    throw new Error("oidcConfig parameter is not supported in Gemini API.");
  return t;
}
function JGe(x) {
  const t = {},
    e = Z(x, ["responsesFile"]);
  e != null && N(t, ["fileName"], e);
  const n = Z(x, ["inlinedResponses", "inlinedResponses"]);
  if (n != null) {
    let s = n;
    (Array.isArray(s) && (s = s.map((c) => pge(c))),
      N(t, ["inlinedResponses"], s));
  }
  const a = Z(x, ["inlinedEmbedContentResponses", "inlinedResponses"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)),
      N(t, ["inlinedEmbedContentResponses"], s));
  }
  return t;
}
function _Ge(x) {
  const t = {},
    e = Z(x, ["predictionsFormat"]);
  e != null && N(t, ["format"], e);
  const n = Z(x, ["gcsDestination", "outputUriPrefix"]);
  n != null && N(t, ["gcsUri"], n);
  const a = Z(x, ["bigqueryDestination", "outputUri"]);
  return (a != null && N(t, ["bigqueryUri"], a), t);
}
function LGe(x) {
  const t = {},
    e = Z(x, ["format"]);
  e != null && N(t, ["predictionsFormat"], e);
  const n = Z(x, ["gcsUri"]);
  n != null && N(t, ["gcsDestination", "outputUriPrefix"], n);
  const a = Z(x, ["bigqueryUri"]);
  if (
    (a != null && N(t, ["bigqueryDestination", "outputUri"], a),
    Z(x, ["fileName"]) !== void 0)
  )
    throw new Error("fileName parameter is not supported in Vertex AI.");
  if (Z(x, ["inlinedResponses"]) !== void 0)
    throw new Error(
      "inlinedResponses parameter is not supported in Vertex AI.",
    );
  if (Z(x, ["inlinedEmbedContentResponses"]) !== void 0)
    throw new Error(
      "inlinedEmbedContentResponses parameter is not supported in Vertex AI.",
    );
  return t;
}
function vN(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["name"], e);
  const n = Z(x, ["metadata", "displayName"]);
  n != null && N(t, ["displayName"], n);
  const a = Z(x, ["metadata", "state"]);
  a != null && N(t, ["state"], Bxe(a));
  const s = Z(x, ["metadata", "createTime"]);
  s != null && N(t, ["createTime"], s);
  const c = Z(x, ["metadata", "endTime"]);
  c != null && N(t, ["endTime"], c);
  const i = Z(x, ["metadata", "updateTime"]);
  i != null && N(t, ["updateTime"], i);
  const r = Z(x, ["metadata", "model"]);
  r != null && N(t, ["model"], r);
  const d = Z(x, ["metadata", "output"]);
  return (d != null && N(t, ["dest"], JGe(jxe(d))), t);
}
function TQ(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["name"], e);
  const n = Z(x, ["displayName"]);
  n != null && N(t, ["displayName"], n);
  const a = Z(x, ["state"]);
  a != null && N(t, ["state"], Bxe(a));
  const s = Z(x, ["error"]);
  s != null && N(t, ["error"], s);
  const c = Z(x, ["createTime"]);
  c != null && N(t, ["createTime"], c);
  const i = Z(x, ["startTime"]);
  i != null && N(t, ["startTime"], i);
  const r = Z(x, ["endTime"]);
  r != null && N(t, ["endTime"], r);
  const d = Z(x, ["updateTime"]);
  d != null && N(t, ["updateTime"], d);
  const h = Z(x, ["model"]);
  h != null && N(t, ["model"], h);
  const b = Z(x, ["inputConfig"]);
  b != null && N(t, ["src"], CGe(b));
  const I = Z(x, ["outputConfig"]);
  I != null && N(t, ["dest"], _Ge(jxe(I)));
  const G = Z(x, ["completionStats"]);
  return (G != null && N(t, ["completionStats"], G), t);
}
function CGe(x) {
  const t = {},
    e = Z(x, ["instancesFormat"]);
  e != null && N(t, ["format"], e);
  const n = Z(x, ["gcsSource", "uris"]);
  n != null && N(t, ["gcsUri"], n);
  const a = Z(x, ["bigquerySource", "inputUri"]);
  return (a != null && N(t, ["bigqueryUri"], a), t);
}
function SGe(x, t) {
  const e = {};
  if (Z(t, ["format"]) !== void 0)
    throw new Error("format parameter is not supported in Gemini API.");
  if (Z(t, ["gcsUri"]) !== void 0)
    throw new Error("gcsUri parameter is not supported in Gemini API.");
  if (Z(t, ["bigqueryUri"]) !== void 0)
    throw new Error("bigqueryUri parameter is not supported in Gemini API.");
  const n = Z(t, ["fileName"]);
  n != null && N(e, ["fileName"], n);
  const a = Z(t, ["inlinedRequests"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => mge(x, c))),
      N(e, ["requests", "requests"], s));
  }
  return e;
}
function UGe(x) {
  const t = {},
    e = Z(x, ["format"]);
  e != null && N(t, ["instancesFormat"], e);
  const n = Z(x, ["gcsUri"]);
  n != null && N(t, ["gcsSource", "uris"], n);
  const a = Z(x, ["bigqueryUri"]);
  if (
    (a != null && N(t, ["bigquerySource", "inputUri"], a),
    Z(x, ["fileName"]) !== void 0)
  )
    throw new Error("fileName parameter is not supported in Vertex AI.");
  if (Z(x, ["inlinedRequests"]) !== void 0)
    throw new Error("inlinedRequests parameter is not supported in Vertex AI.");
  return t;
}
function TGe(x) {
  const t = {},
    e = Z(x, ["data"]);
  if ((e != null && N(t, ["data"], e), Z(x, ["displayName"]) !== void 0))
    throw new Error("displayName parameter is not supported in Gemini API.");
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function MGe(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], Mm(x, n)), e);
}
function jGe(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], Mm(x, n)), e);
}
function BGe(x) {
  const t = {},
    e = Z(x, ["content"]);
  e != null && N(t, ["content"], e);
  const n = Z(x, ["citationMetadata"]);
  n != null && N(t, ["citationMetadata"], zGe(n));
  const a = Z(x, ["tokenCount"]);
  a != null && N(t, ["tokenCount"], a);
  const s = Z(x, ["finishReason"]);
  s != null && N(t, ["finishReason"], s);
  const c = Z(x, ["groundingMetadata"]);
  c != null && N(t, ["groundingMetadata"], c);
  const i = Z(x, ["avgLogprobs"]);
  i != null && N(t, ["avgLogprobs"], i);
  const r = Z(x, ["index"]);
  r != null && N(t, ["index"], r);
  const d = Z(x, ["logprobsResult"]);
  d != null && N(t, ["logprobsResult"], d);
  const h = Z(x, ["safetyRatings"]);
  if (h != null) {
    let I = h;
    (Array.isArray(I) && (I = I.map((G) => G)), N(t, ["safetyRatings"], I));
  }
  const b = Z(x, ["urlContextMetadata"]);
  return (b != null && N(t, ["urlContextMetadata"], b), t);
}
function zGe(x) {
  const t = {},
    e = Z(x, ["citationSources"]);
  if (e != null) {
    let n = e;
    (Array.isArray(n) && (n = n.map((a) => a)), N(t, ["citations"], n));
  }
  return t;
}
function zxe(x) {
  const t = {},
    e = Z(x, ["parts"]);
  if (e != null) {
    let a = e;
    (Array.isArray(a) && (a = a.map((s) => Wge(s))), N(t, ["parts"], a));
  }
  const n = Z(x, ["role"]);
  return (n != null && N(t, ["role"], n), t);
}
function KGe(x, t) {
  const e = {},
    n = Z(x, ["displayName"]);
  if (
    (t !== void 0 && n != null && N(t, ["batch", "displayName"], n),
    Z(x, ["dest"]) !== void 0)
  )
    throw new Error("dest parameter is not supported in Gemini API.");
  return e;
}
function PGe(x, t) {
  const e = {},
    n = Z(x, ["displayName"]);
  t !== void 0 && n != null && N(t, ["displayName"], n);
  const a = Z(x, ["dest"]);
  return (t !== void 0 && a != null && N(t, ["outputConfig"], LGe(AGe(a))), e);
}
function cz(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["_url", "model"], tn(x, n));
  const a = Z(t, ["src"]);
  a != null && N(e, ["batch", "inputConfig"], SGe(x, Mxe(x, a)));
  const s = Z(t, ["config"]);
  return (s != null && KGe(s, e), e);
}
function OGe(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["model"], tn(x, n));
  const a = Z(t, ["src"]);
  a != null && N(e, ["inputConfig"], UGe(Mxe(x, a)));
  const s = Z(t, ["config"]);
  return (s != null && PGe(s, e), e);
}
function DGe(x, t) {
  const e = {},
    n = Z(x, ["displayName"]);
  return (t !== void 0 && n != null && N(t, ["batch", "displayName"], n), e);
}
function qGe(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["_url", "model"], tn(x, n));
  const a = Z(t, ["src"]);
  a != null && N(e, ["batch", "inputConfig"], sge(x, a));
  const s = Z(t, ["config"]);
  return (s != null && DGe(s, e), e);
}
function $Ge(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], Mm(x, n)), e);
}
function ege(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], Mm(x, n)), e);
}
function tge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["name"]);
  n != null && N(t, ["name"], n);
  const a = Z(x, ["done"]);
  a != null && N(t, ["done"], a);
  const s = Z(x, ["error"]);
  return (s != null && N(t, ["error"], s), t);
}
function xge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["name"]);
  n != null && N(t, ["name"], n);
  const a = Z(x, ["done"]);
  a != null && N(t, ["done"], a);
  const s = Z(x, ["error"]);
  return (s != null && N(t, ["error"], s), t);
}
function nge(x, t) {
  const e = {},
    n = Z(t, ["contents"]);
  if (n != null) {
    let s = C8(x, n);
    (Array.isArray(s) && (s = s.map((c) => c)),
      N(e, ["requests[]", "request", "content"], s));
  }
  const a = Z(t, ["config"]);
  return (
    a != null &&
      (N(e, ["_self"], age(a, e)),
      Dfe(e, { "requests[].*": "requests[].request.*" })),
    e
  );
}
function age(x, t) {
  const e = {},
    n = Z(x, ["taskType"]);
  t !== void 0 && n != null && N(t, ["requests[]", "taskType"], n);
  const a = Z(x, ["title"]);
  t !== void 0 && a != null && N(t, ["requests[]", "title"], a);
  const s = Z(x, ["outputDimensionality"]);
  if (
    (t !== void 0 &&
      s != null &&
      N(t, ["requests[]", "outputDimensionality"], s),
    Z(x, ["mimeType"]) !== void 0)
  )
    throw new Error("mimeType parameter is not supported in Gemini API.");
  if (Z(x, ["autoTruncate"]) !== void 0)
    throw new Error("autoTruncate parameter is not supported in Gemini API.");
  return e;
}
function sge(x, t) {
  const e = {},
    n = Z(t, ["fileName"]);
  n != null && N(e, ["file_name"], n);
  const a = Z(t, ["inlinedRequests"]);
  return (a != null && N(e, ["requests"], nge(x, a)), e);
}
function lge(x) {
  const t = {};
  if (Z(x, ["displayName"]) !== void 0)
    throw new Error("displayName parameter is not supported in Gemini API.");
  const e = Z(x, ["fileUri"]);
  e != null && N(t, ["fileUri"], e);
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function cge(x) {
  const t = {},
    e = Z(x, ["id"]);
  e != null && N(t, ["id"], e);
  const n = Z(x, ["args"]);
  n != null && N(t, ["args"], n);
  const a = Z(x, ["name"]);
  if ((a != null && N(t, ["name"], a), Z(x, ["partialArgs"]) !== void 0))
    throw new Error("partialArgs parameter is not supported in Gemini API.");
  if (Z(x, ["willContinue"]) !== void 0)
    throw new Error("willContinue parameter is not supported in Gemini API.");
  return t;
}
function ige(x) {
  const t = {},
    e = Z(x, ["allowedFunctionNames"]);
  e != null && N(t, ["allowedFunctionNames"], e);
  const n = Z(x, ["mode"]);
  if (
    (n != null && N(t, ["mode"], n),
    Z(x, ["streamFunctionCallArguments"]) !== void 0)
  )
    throw new Error(
      "streamFunctionCallArguments parameter is not supported in Gemini API.",
    );
  return t;
}
function oge(x, t, e) {
  const n = {},
    a = Z(t, ["systemInstruction"]);
  e !== void 0 && a != null && N(e, ["systemInstruction"], zxe(Vs(a)));
  const s = Z(t, ["temperature"]);
  s != null && N(n, ["temperature"], s);
  const c = Z(t, ["topP"]);
  c != null && N(n, ["topP"], c);
  const i = Z(t, ["topK"]);
  i != null && N(n, ["topK"], i);
  const r = Z(t, ["candidateCount"]);
  r != null && N(n, ["candidateCount"], r);
  const d = Z(t, ["maxOutputTokens"]);
  d != null && N(n, ["maxOutputTokens"], d);
  const h = Z(t, ["stopSequences"]);
  h != null && N(n, ["stopSequences"], h);
  const b = Z(t, ["responseLogprobs"]);
  b != null && N(n, ["responseLogprobs"], b);
  const I = Z(t, ["logprobs"]);
  I != null && N(n, ["logprobs"], I);
  const G = Z(t, ["presencePenalty"]);
  G != null && N(n, ["presencePenalty"], G);
  const f = Z(t, ["frequencyPenalty"]);
  f != null && N(n, ["frequencyPenalty"], f);
  const W = Z(t, ["seed"]);
  W != null && N(n, ["seed"], W);
  const V = Z(t, ["responseMimeType"]);
  V != null && N(n, ["responseMimeType"], V);
  const v = Z(t, ["responseSchema"]);
  v != null && N(n, ["responseSchema"], S8(v));
  const F = Z(t, ["responseJsonSchema"]);
  if (
    (F != null && N(n, ["responseJsonSchema"], F),
    Z(t, ["routingConfig"]) !== void 0)
  )
    throw new Error("routingConfig parameter is not supported in Gemini API.");
  if (Z(t, ["modelSelectionConfig"]) !== void 0)
    throw new Error(
      "modelSelectionConfig parameter is not supported in Gemini API.",
    );
  const y = Z(t, ["safetySettings"]);
  if (e !== void 0 && y != null) {
    let B = y;
    (Array.isArray(B) && (B = B.map((L) => wge(L))),
      N(e, ["safetySettings"], B));
  }
  const X = Z(t, ["tools"]);
  if (e !== void 0 && X != null) {
    let B = Tm(X);
    (Array.isArray(B) && (B = B.map((L) => Rge(Um(L)))), N(e, ["tools"], B));
  }
  const w = Z(t, ["toolConfig"]);
  if (
    (e !== void 0 && w != null && N(e, ["toolConfig"], Vge(w)),
    Z(t, ["labels"]) !== void 0)
  )
    throw new Error("labels parameter is not supported in Gemini API.");
  const R = Z(t, ["cachedContent"]);
  e !== void 0 && R != null && N(e, ["cachedContent"], jr(x, R));
  const E = Z(t, ["responseModalities"]);
  E != null && N(n, ["responseModalities"], E);
  const Y = Z(t, ["mediaResolution"]);
  Y != null && N(n, ["mediaResolution"], Y);
  const H = Z(t, ["speechConfig"]);
  if (
    (H != null && N(n, ["speechConfig"], U8(H)),
    Z(t, ["audioTimestamp"]) !== void 0)
  )
    throw new Error("audioTimestamp parameter is not supported in Gemini API.");
  const Q = Z(t, ["thinkingConfig"]);
  Q != null && N(n, ["thinkingConfig"], Q);
  const _ = Z(t, ["imageConfig"]);
  _ != null && N(n, ["imageConfig"], bge(_));
  const M = Z(t, ["enableEnhancedCivicAnswers"]);
  if (
    (M != null && N(n, ["enableEnhancedCivicAnswers"], M),
    Z(t, ["modelArmorConfig"]) !== void 0)
  )
    throw new Error(
      "modelArmorConfig parameter is not supported in Gemini API.",
    );
  const j = Z(t, ["serviceTier"]);
  return (e !== void 0 && j != null && N(e, ["serviceTier"], j), n);
}
function rge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["candidates"]);
  if (n != null) {
    let d = n;
    (Array.isArray(d) && (d = d.map((h) => BGe(h))), N(t, ["candidates"], d));
  }
  const a = Z(x, ["modelVersion"]);
  a != null && N(t, ["modelVersion"], a);
  const s = Z(x, ["promptFeedback"]);
  s != null && N(t, ["promptFeedback"], s);
  const c = Z(x, ["responseId"]);
  c != null && N(t, ["responseId"], c);
  const i = Z(x, ["usageMetadata"]);
  i != null && N(t, ["usageMetadata"], i);
  const r = Z(x, ["modelStatus"]);
  return (r != null && N(t, ["modelStatus"], r), t);
}
function dge(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], Mm(x, n)), e);
}
function uge(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], Mm(x, n)), e);
}
function hge(x) {
  const t = {},
    e = Z(x, ["authConfig"]);
  e != null && N(t, ["authConfig"], QGe(e));
  const n = Z(x, ["enableWidget"]);
  return (n != null && N(t, ["enableWidget"], n), t);
}
function Ige(x) {
  const t = {},
    e = Z(x, ["searchTypes"]);
  if (
    (e != null && N(t, ["searchTypes"], e),
    Z(x, ["blockingConfidence"]) !== void 0)
  )
    throw new Error(
      "blockingConfidence parameter is not supported in Gemini API.",
    );
  if (Z(x, ["excludeDomains"]) !== void 0)
    throw new Error("excludeDomains parameter is not supported in Gemini API.");
  const n = Z(x, ["timeRangeFilter"]);
  return (n != null && N(t, ["timeRangeFilter"], n), t);
}
function bge(x) {
  const t = {},
    e = Z(x, ["aspectRatio"]);
  e != null && N(t, ["aspectRatio"], e);
  const n = Z(x, ["imageSize"]);
  if (
    (n != null && N(t, ["imageSize"], n), Z(x, ["personGeneration"]) !== void 0)
  )
    throw new Error(
      "personGeneration parameter is not supported in Gemini API.",
    );
  if (Z(x, ["prominentPeople"]) !== void 0)
    throw new Error(
      "prominentPeople parameter is not supported in Gemini API.",
    );
  if (Z(x, ["outputMimeType"]) !== void 0)
    throw new Error("outputMimeType parameter is not supported in Gemini API.");
  if (Z(x, ["outputCompressionQuality"]) !== void 0)
    throw new Error(
      "outputCompressionQuality parameter is not supported in Gemini API.",
    );
  if (Z(x, ["imageOutputOptions"]) !== void 0)
    throw new Error(
      "imageOutputOptions parameter is not supported in Gemini API.",
    );
  return t;
}
function mge(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["request", "model"], tn(x, n));
  const a = Z(t, ["contents"]);
  if (a != null) {
    let i = F2(a);
    (Array.isArray(i) && (i = i.map((r) => zxe(r))),
      N(e, ["request", "contents"], i));
  }
  const s = Z(t, ["metadata"]);
  s != null && N(e, ["metadata"], s);
  const c = Z(t, ["config"]);
  return (
    c != null &&
      N(e, ["request", "generationConfig"], oge(x, c, Z(e, ["request"], {}))),
    e
  );
}
function pge(x) {
  const t = {},
    e = Z(x, ["response"]);
  e != null && N(t, ["response"], rge(e));
  const n = Z(x, ["metadata"]);
  n != null && N(t, ["metadata"], n);
  const a = Z(x, ["error"]);
  return (a != null && N(t, ["error"], a), t);
}
function fge(x, t) {
  const e = {},
    n = Z(x, ["pageSize"]);
  t !== void 0 && n != null && N(t, ["_query", "pageSize"], n);
  const a = Z(x, ["pageToken"]);
  if (
    (t !== void 0 && a != null && N(t, ["_query", "pageToken"], a),
    Z(x, ["filter"]) !== void 0)
  )
    throw new Error("filter parameter is not supported in Gemini API.");
  return e;
}
function Gge(x, t) {
  const e = {},
    n = Z(x, ["pageSize"]);
  t !== void 0 && n != null && N(t, ["_query", "pageSize"], n);
  const a = Z(x, ["pageToken"]);
  t !== void 0 && a != null && N(t, ["_query", "pageToken"], a);
  const s = Z(x, ["filter"]);
  return (t !== void 0 && s != null && N(t, ["_query", "filter"], s), e);
}
function gge(x) {
  const t = {},
    e = Z(x, ["config"]);
  return (e != null && fge(e, t), t);
}
function Zge(x) {
  const t = {},
    e = Z(x, ["config"]);
  return (e != null && Gge(e, t), t);
}
function yge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["nextPageToken"]);
  n != null && N(t, ["nextPageToken"], n);
  const a = Z(x, ["operations"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => vN(c))), N(t, ["batchJobs"], s));
  }
  return t;
}
function Nge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["nextPageToken"]);
  n != null && N(t, ["nextPageToken"], n);
  const a = Z(x, ["batchPredictionJobs"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => TQ(c))), N(t, ["batchJobs"], s));
  }
  return t;
}
function Wge(x) {
  const t = {},
    e = Z(x, ["mediaResolution"]);
  e != null && N(t, ["mediaResolution"], e);
  const n = Z(x, ["codeExecutionResult"]);
  n != null && N(t, ["codeExecutionResult"], n);
  const a = Z(x, ["executableCode"]);
  a != null && N(t, ["executableCode"], a);
  const s = Z(x, ["fileData"]);
  s != null && N(t, ["fileData"], lge(s));
  const c = Z(x, ["functionCall"]);
  c != null && N(t, ["functionCall"], cge(c));
  const i = Z(x, ["functionResponse"]);
  i != null && N(t, ["functionResponse"], i);
  const r = Z(x, ["inlineData"]);
  r != null && N(t, ["inlineData"], TGe(r));
  const d = Z(x, ["text"]);
  d != null && N(t, ["text"], d);
  const h = Z(x, ["thought"]);
  h != null && N(t, ["thought"], h);
  const b = Z(x, ["thoughtSignature"]);
  b != null && N(t, ["thoughtSignature"], b);
  const I = Z(x, ["videoMetadata"]);
  I != null && N(t, ["videoMetadata"], I);
  const G = Z(x, ["toolCall"]);
  G != null && N(t, ["toolCall"], G);
  const f = Z(x, ["toolResponse"]);
  f != null && N(t, ["toolResponse"], f);
  const W = Z(x, ["partMetadata"]);
  return (W != null && N(t, ["partMetadata"], W), t);
}
function wge(x) {
  const t = {},
    e = Z(x, ["category"]);
  if ((e != null && N(t, ["category"], e), Z(x, ["method"]) !== void 0))
    throw new Error("method parameter is not supported in Gemini API.");
  const n = Z(x, ["threshold"]);
  return (n != null && N(t, ["threshold"], n), t);
}
function Vge(x) {
  const t = {},
    e = Z(x, ["retrievalConfig"]);
  e != null && N(t, ["retrievalConfig"], e);
  const n = Z(x, ["functionCallingConfig"]);
  n != null && N(t, ["functionCallingConfig"], ige(n));
  const a = Z(x, ["includeServerSideToolInvocations"]);
  return (a != null && N(t, ["includeServerSideToolInvocations"], a), t);
}
function Rge(x) {
  const t = {};
  if (Z(x, ["retrieval"]) !== void 0)
    throw new Error("retrieval parameter is not supported in Gemini API.");
  const e = Z(x, ["computerUse"]);
  e != null && N(t, ["computerUse"], e);
  const n = Z(x, ["fileSearch"]);
  n != null && N(t, ["fileSearch"], n);
  const a = Z(x, ["googleSearch"]);
  a != null && N(t, ["googleSearch"], Ige(a));
  const s = Z(x, ["googleMaps"]);
  s != null && N(t, ["googleMaps"], hge(s));
  const c = Z(x, ["codeExecution"]);
  if (
    (c != null && N(t, ["codeExecution"], c),
    Z(x, ["enterpriseWebSearch"]) !== void 0)
  )
    throw new Error(
      "enterpriseWebSearch parameter is not supported in Gemini API.",
    );
  const i = Z(x, ["functionDeclarations"]);
  if (i != null) {
    let b = i;
    (Array.isArray(b) && (b = b.map((I) => I)),
      N(t, ["functionDeclarations"], b));
  }
  const r = Z(x, ["googleSearchRetrieval"]);
  if (
    (r != null && N(t, ["googleSearchRetrieval"], r),
    Z(x, ["parallelAiSearch"]) !== void 0)
  )
    throw new Error(
      "parallelAiSearch parameter is not supported in Gemini API.",
    );
  const d = Z(x, ["urlContext"]);
  d != null && N(t, ["urlContext"], d);
  const h = Z(x, ["mcpServers"]);
  if (h != null) {
    let b = h;
    (Array.isArray(b) && (b = b.map((I) => I)), N(t, ["mcpServers"], b));
  }
  return t;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ var Jr;
(function (x) {
  ((x.PAGED_ITEM_BATCH_JOBS = "batchJobs"),
    (x.PAGED_ITEM_MODELS = "models"),
    (x.PAGED_ITEM_TUNING_JOBS = "tuningJobs"),
    (x.PAGED_ITEM_FILES = "files"),
    (x.PAGED_ITEM_CACHED_CONTENTS = "cachedContents"),
    (x.PAGED_ITEM_FILE_SEARCH_STORES = "fileSearchStores"),
    (x.PAGED_ITEM_DOCUMENTS = "documents"));
})(Jr || (Jr = {}));
class Th {
  constructor(t, e, n, a) {
    ((this.pageInternal = []),
      (this.paramsInternal = {}),
      (this.requestInternal = e),
      this.init(t, n, a));
  }
  init(t, e, n) {
    var a, s;
    ((this.nameInternal = t),
      (this.pageInternal = e[this.nameInternal] || []),
      (this.sdkHttpResponseInternal = e?.sdkHttpResponse),
      (this.idxInternal = 0));
    let c = { config: {} };
    (!n || Object.keys(n).length === 0
      ? (c = { config: {} })
      : typeof n == "object"
        ? (c = Object.assign({}, n))
        : (c = n),
      c.config && (c.config.pageToken = e.nextPageToken),
      (this.paramsInternal = c),
      (this.pageInternalSize =
        (s = (a = c.config) === null || a === void 0 ? void 0 : a.pageSize) !==
          null && s !== void 0
          ? s
          : this.pageInternal.length));
  }
  initNextPage(t) {
    this.init(this.nameInternal, t, this.paramsInternal);
  }
  get page() {
    return this.pageInternal;
  }
  get name() {
    return this.nameInternal;
  }
  get pageSize() {
    return this.pageInternalSize;
  }
  get sdkHttpResponse() {
    return this.sdkHttpResponseInternal;
  }
  get params() {
    return this.paramsInternal;
  }
  get pageLength() {
    return this.pageInternal.length;
  }
  getItem(t) {
    return this.pageInternal[t];
  }
  [Symbol.asyncIterator]() {
    return {
      next: async () => {
        if (this.idxInternal >= this.pageLength)
          if (this.hasNextPage()) await this.nextPage();
          else return { value: void 0, done: !0 };
        const t = this.getItem(this.idxInternal);
        return ((this.idxInternal += 1), { value: t, done: !1 });
      },
      return: async () => ({ value: void 0, done: !0 }),
    };
  }
  async nextPage() {
    if (!this.hasNextPage()) throw new Error("No more pages to fetch.");
    const t = await this.requestInternal(this.params);
    return (this.initNextPage(t), this.page);
  }
  hasNextPage() {
    var t;
    return (
      ((t = this.params.config) === null || t === void 0
        ? void 0
        : t.pageToken) !== void 0
    );
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class vge extends Mr {
  constructor(t) {
    (super(),
      (this.apiClient = t),
      (this.list = async (e = {}) =>
        new Th(
          Jr.PAGED_ITEM_BATCH_JOBS,
          (n) => this.listInternal(n),
          await this.listInternal(e),
          e,
        )),
      (this.create = async (e) => (
        this.apiClient.isVertexAI() &&
          (e.config = this.formatDestination(e.src, e.config)),
        this.createInternal(e)
      )),
      (this.createEmbeddings = async (e) => {
        if (
          (console.warn(
            "batches.createEmbeddings() is experimental and may change without notice.",
          ),
          this.apiClient.isVertexAI())
        )
          throw new Error(
            "Vertex AI does not support batches.createEmbeddings.",
          );
        return this.createEmbeddingsInternal(e);
      }));
  }
  createInlinedGenerateContentRequest(t) {
    const e = cz(this.apiClient, t),
      n = e._url,
      a = k0("{model}:batchGenerateContent", n),
      i = e.batch.inputConfig.requests,
      r = i.requests,
      d = [];
    for (const h of r) {
      const b = Object.assign({}, h);
      if (b.systemInstruction) {
        const I = b.systemInstruction;
        delete b.systemInstruction;
        const G = b.request;
        ((G.systemInstruction = I), (b.request = G));
      }
      d.push(b);
    }
    return (
      (i.requests = d),
      delete e.config,
      delete e._url,
      delete e._query,
      { path: a, body: e }
    );
  }
  getGcsUri(t) {
    if (typeof t == "string") return t.startsWith("gs://") ? t : void 0;
    if (!Array.isArray(t) && t.gcsUri && t.gcsUri.length > 0)
      return t.gcsUri[0];
  }
  getBigqueryUri(t) {
    if (typeof t == "string") return t.startsWith("bq://") ? t : void 0;
    if (!Array.isArray(t)) return t.bigqueryUri;
  }
  formatDestination(t, e) {
    const n = e ? Object.assign({}, e) : {},
      a = Date.now().toString();
    if (
      (n.displayName || (n.displayName = `genaiBatchJob_${a}`),
      n.dest === void 0)
    ) {
      const s = this.getGcsUri(t),
        c = this.getBigqueryUri(t);
      if (s)
        s.endsWith(".jsonl")
          ? (n.dest = `${s.slice(0, -6)}/dest`)
          : (n.dest = `${s}_dest_${a}`);
      else if (c) n.dest = `${c}_dest_${a}`;
      else
        throw new Error(
          "Unsupported source for Vertex AI: No GCS or BigQuery URI found.",
        );
    }
    return n;
  }
  async createInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = OGe(this.apiClient, t);
      return (
        (i = k0("batchPredictionJobs", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => TQ(h))
      );
    } else {
      const d = cz(this.apiClient, t);
      return (
        (i = k0("{model}:batchGenerateContent", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => vN(h))
      );
    }
  }
  async createEmbeddingsInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = qGe(this.apiClient, t);
      return (
        (s = k0("{model}:asyncBatchEmbedContent", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => vN(r))
      );
    }
  }
  async get(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = uge(this.apiClient, t);
      return (
        (i = k0("batchPredictionJobs/{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => TQ(h))
      );
    } else {
      const d = dge(this.apiClient, t);
      return (
        (i = k0("batches/{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => vN(h))
      );
    }
  }
  async cancel(t) {
    var e, n, a, s;
    let c = "",
      i = {};
    if (this.apiClient.isVertexAI()) {
      const r = jGe(this.apiClient, t);
      ((c = k0("batchPredictionJobs/{name}:cancel", r._url)),
        (i = r._query),
        delete r._url,
        delete r._query,
        await this.apiClient.request({
          path: c,
          queryParams: i,
          body: JSON.stringify(r),
          httpMethod: "POST",
          httpOptions:
            (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
          abortSignal:
            (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
        }));
    } else {
      const r = MGe(this.apiClient, t);
      ((c = k0("batches/{name}:cancel", r._url)),
        (i = r._query),
        delete r._url,
        delete r._query,
        await this.apiClient.request({
          path: c,
          queryParams: i,
          body: JSON.stringify(r),
          httpMethod: "POST",
          httpOptions:
            (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
          abortSignal:
            (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
        }));
    }
  }
  async listInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Zge(t);
      return (
        (i = k0("batchPredictionJobs", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = Nge(h),
            I = new nz();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = gge(t);
      return (
        (i = k0("batches", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = yge(h),
            I = new nz();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async delete(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = ege(this.apiClient, t);
      return (
        (i = k0("batchPredictionJobs/{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "DELETE",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => xge(h))
      );
    } else {
      const d = $Ge(this.apiClient, t);
      return (
        (i = k0("batches/{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "DELETE",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => tge(h))
      );
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function Xge(x) {
  const t = {},
    e = Z(x, ["apiKey"]);
  if ((e != null && N(t, ["apiKey"], e), Z(x, ["apiKeyConfig"]) !== void 0))
    throw new Error("apiKeyConfig parameter is not supported in Gemini API.");
  if (Z(x, ["authType"]) !== void 0)
    throw new Error("authType parameter is not supported in Gemini API.");
  if (Z(x, ["googleServiceAccountConfig"]) !== void 0)
    throw new Error(
      "googleServiceAccountConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["httpBasicAuthConfig"]) !== void 0)
    throw new Error(
      "httpBasicAuthConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["oauthConfig"]) !== void 0)
    throw new Error("oauthConfig parameter is not supported in Gemini API.");
  if (Z(x, ["oidcConfig"]) !== void 0)
    throw new Error("oidcConfig parameter is not supported in Gemini API.");
  return t;
}
function Fge(x) {
  const t = {},
    e = Z(x, ["data"]);
  if ((e != null && N(t, ["data"], e), Z(x, ["displayName"]) !== void 0))
    throw new Error("displayName parameter is not supported in Gemini API.");
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function iz(x) {
  const t = {},
    e = Z(x, ["parts"]);
  if (e != null) {
    let a = e;
    (Array.isArray(a) && (a = a.map((s) => $ge(s))), N(t, ["parts"], a));
  }
  const n = Z(x, ["role"]);
  return (n != null && N(t, ["role"], n), t);
}
function oz(x) {
  const t = {},
    e = Z(x, ["parts"]);
  if (e != null) {
    let a = e;
    (Array.isArray(a) && (a = a.map((s) => eZe(s))), N(t, ["parts"], a));
  }
  const n = Z(x, ["role"]);
  return (n != null && N(t, ["role"], n), t);
}
function Ege(x, t) {
  const e = {},
    n = Z(x, ["ttl"]);
  t !== void 0 && n != null && N(t, ["ttl"], n);
  const a = Z(x, ["expireTime"]);
  t !== void 0 && a != null && N(t, ["expireTime"], a);
  const s = Z(x, ["displayName"]);
  t !== void 0 && s != null && N(t, ["displayName"], s);
  const c = Z(x, ["contents"]);
  if (t !== void 0 && c != null) {
    let h = F2(c);
    (Array.isArray(h) && (h = h.map((b) => iz(b))), N(t, ["contents"], h));
  }
  const i = Z(x, ["systemInstruction"]);
  t !== void 0 && i != null && N(t, ["systemInstruction"], iz(Vs(i)));
  const r = Z(x, ["tools"]);
  if (t !== void 0 && r != null) {
    let h = r;
    (Array.isArray(h) && (h = h.map((b) => nZe(b))), N(t, ["tools"], h));
  }
  const d = Z(x, ["toolConfig"]);
  if (
    (t !== void 0 && d != null && N(t, ["toolConfig"], tZe(d)),
    Z(x, ["kmsKeyName"]) !== void 0)
  )
    throw new Error("kmsKeyName parameter is not supported in Gemini API.");
  return e;
}
function Yge(x, t) {
  const e = {},
    n = Z(x, ["ttl"]);
  t !== void 0 && n != null && N(t, ["ttl"], n);
  const a = Z(x, ["expireTime"]);
  t !== void 0 && a != null && N(t, ["expireTime"], a);
  const s = Z(x, ["displayName"]);
  t !== void 0 && s != null && N(t, ["displayName"], s);
  const c = Z(x, ["contents"]);
  if (t !== void 0 && c != null) {
    let b = F2(c);
    (Array.isArray(b) && (b = b.map((I) => oz(I))), N(t, ["contents"], b));
  }
  const i = Z(x, ["systemInstruction"]);
  t !== void 0 && i != null && N(t, ["systemInstruction"], oz(Vs(i)));
  const r = Z(x, ["tools"]);
  if (t !== void 0 && r != null) {
    let b = r;
    (Array.isArray(b) && (b = b.map((I) => aZe(I))), N(t, ["tools"], b));
  }
  const d = Z(x, ["toolConfig"]);
  t !== void 0 && d != null && N(t, ["toolConfig"], xZe(d));
  const h = Z(x, ["kmsKeyName"]);
  return (
    t !== void 0 && h != null && N(t, ["encryption_spec", "kmsKeyName"], h),
    e
  );
}
function kge(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["model"], Hxe(x, n));
  const a = Z(t, ["config"]);
  return (a != null && Ege(a, e), e);
}
function Age(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["model"], Hxe(x, n));
  const a = Z(t, ["config"]);
  return (a != null && Yge(a, e), e);
}
function Hge(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], jr(x, n)), e);
}
function Qge(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], jr(x, n)), e);
}
function Jge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  return (e != null && N(t, ["sdkHttpResponse"], e), t);
}
function _ge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  return (e != null && N(t, ["sdkHttpResponse"], e), t);
}
function Lge(x) {
  const t = {};
  if (Z(x, ["displayName"]) !== void 0)
    throw new Error("displayName parameter is not supported in Gemini API.");
  const e = Z(x, ["fileUri"]);
  e != null && N(t, ["fileUri"], e);
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function Cge(x) {
  const t = {},
    e = Z(x, ["id"]);
  e != null && N(t, ["id"], e);
  const n = Z(x, ["args"]);
  n != null && N(t, ["args"], n);
  const a = Z(x, ["name"]);
  if ((a != null && N(t, ["name"], a), Z(x, ["partialArgs"]) !== void 0))
    throw new Error("partialArgs parameter is not supported in Gemini API.");
  if (Z(x, ["willContinue"]) !== void 0)
    throw new Error("willContinue parameter is not supported in Gemini API.");
  return t;
}
function Sge(x) {
  const t = {},
    e = Z(x, ["allowedFunctionNames"]);
  e != null && N(t, ["allowedFunctionNames"], e);
  const n = Z(x, ["mode"]);
  if (
    (n != null && N(t, ["mode"], n),
    Z(x, ["streamFunctionCallArguments"]) !== void 0)
  )
    throw new Error(
      "streamFunctionCallArguments parameter is not supported in Gemini API.",
    );
  return t;
}
function Uge(x) {
  const t = {},
    e = Z(x, ["description"]);
  e != null && N(t, ["description"], e);
  const n = Z(x, ["name"]);
  n != null && N(t, ["name"], n);
  const a = Z(x, ["parameters"]);
  a != null && N(t, ["parameters"], a);
  const s = Z(x, ["parametersJsonSchema"]);
  s != null && N(t, ["parametersJsonSchema"], s);
  const c = Z(x, ["response"]);
  c != null && N(t, ["response"], c);
  const i = Z(x, ["responseJsonSchema"]);
  if (
    (i != null && N(t, ["responseJsonSchema"], i),
    Z(x, ["behavior"]) !== void 0)
  )
    throw new Error("behavior parameter is not supported in Vertex AI.");
  return t;
}
function Tge(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], jr(x, n)), e);
}
function Mge(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  return (n != null && N(e, ["_url", "name"], jr(x, n)), e);
}
function jge(x) {
  const t = {},
    e = Z(x, ["authConfig"]);
  e != null && N(t, ["authConfig"], Xge(e));
  const n = Z(x, ["enableWidget"]);
  return (n != null && N(t, ["enableWidget"], n), t);
}
function Bge(x) {
  const t = {},
    e = Z(x, ["searchTypes"]);
  if (
    (e != null && N(t, ["searchTypes"], e),
    Z(x, ["blockingConfidence"]) !== void 0)
  )
    throw new Error(
      "blockingConfidence parameter is not supported in Gemini API.",
    );
  if (Z(x, ["excludeDomains"]) !== void 0)
    throw new Error("excludeDomains parameter is not supported in Gemini API.");
  const n = Z(x, ["timeRangeFilter"]);
  return (n != null && N(t, ["timeRangeFilter"], n), t);
}
function zge(x, t) {
  const e = {},
    n = Z(x, ["pageSize"]);
  t !== void 0 && n != null && N(t, ["_query", "pageSize"], n);
  const a = Z(x, ["pageToken"]);
  return (t !== void 0 && a != null && N(t, ["_query", "pageToken"], a), e);
}
function Kge(x, t) {
  const e = {},
    n = Z(x, ["pageSize"]);
  t !== void 0 && n != null && N(t, ["_query", "pageSize"], n);
  const a = Z(x, ["pageToken"]);
  return (t !== void 0 && a != null && N(t, ["_query", "pageToken"], a), e);
}
function Pge(x) {
  const t = {},
    e = Z(x, ["config"]);
  return (e != null && zge(e, t), t);
}
function Oge(x) {
  const t = {},
    e = Z(x, ["config"]);
  return (e != null && Kge(e, t), t);
}
function Dge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["nextPageToken"]);
  n != null && N(t, ["nextPageToken"], n);
  const a = Z(x, ["cachedContents"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)), N(t, ["cachedContents"], s));
  }
  return t;
}
function qge(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["nextPageToken"]);
  n != null && N(t, ["nextPageToken"], n);
  const a = Z(x, ["cachedContents"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)), N(t, ["cachedContents"], s));
  }
  return t;
}
function $ge(x) {
  const t = {},
    e = Z(x, ["mediaResolution"]);
  e != null && N(t, ["mediaResolution"], e);
  const n = Z(x, ["codeExecutionResult"]);
  n != null && N(t, ["codeExecutionResult"], n);
  const a = Z(x, ["executableCode"]);
  a != null && N(t, ["executableCode"], a);
  const s = Z(x, ["fileData"]);
  s != null && N(t, ["fileData"], Lge(s));
  const c = Z(x, ["functionCall"]);
  c != null && N(t, ["functionCall"], Cge(c));
  const i = Z(x, ["functionResponse"]);
  i != null && N(t, ["functionResponse"], i);
  const r = Z(x, ["inlineData"]);
  r != null && N(t, ["inlineData"], Fge(r));
  const d = Z(x, ["text"]);
  d != null && N(t, ["text"], d);
  const h = Z(x, ["thought"]);
  h != null && N(t, ["thought"], h);
  const b = Z(x, ["thoughtSignature"]);
  b != null && N(t, ["thoughtSignature"], b);
  const I = Z(x, ["videoMetadata"]);
  I != null && N(t, ["videoMetadata"], I);
  const G = Z(x, ["toolCall"]);
  G != null && N(t, ["toolCall"], G);
  const f = Z(x, ["toolResponse"]);
  f != null && N(t, ["toolResponse"], f);
  const W = Z(x, ["partMetadata"]);
  return (W != null && N(t, ["partMetadata"], W), t);
}
function eZe(x) {
  const t = {},
    e = Z(x, ["mediaResolution"]);
  e != null && N(t, ["mediaResolution"], e);
  const n = Z(x, ["codeExecutionResult"]);
  n != null && N(t, ["codeExecutionResult"], n);
  const a = Z(x, ["executableCode"]);
  a != null && N(t, ["executableCode"], a);
  const s = Z(x, ["fileData"]);
  s != null && N(t, ["fileData"], s);
  const c = Z(x, ["functionCall"]);
  c != null && N(t, ["functionCall"], c);
  const i = Z(x, ["functionResponse"]);
  i != null && N(t, ["functionResponse"], i);
  const r = Z(x, ["inlineData"]);
  r != null && N(t, ["inlineData"], r);
  const d = Z(x, ["text"]);
  d != null && N(t, ["text"], d);
  const h = Z(x, ["thought"]);
  h != null && N(t, ["thought"], h);
  const b = Z(x, ["thoughtSignature"]);
  b != null && N(t, ["thoughtSignature"], b);
  const I = Z(x, ["videoMetadata"]);
  if ((I != null && N(t, ["videoMetadata"], I), Z(x, ["toolCall"]) !== void 0))
    throw new Error("toolCall parameter is not supported in Vertex AI.");
  if (Z(x, ["toolResponse"]) !== void 0)
    throw new Error("toolResponse parameter is not supported in Vertex AI.");
  if (Z(x, ["partMetadata"]) !== void 0)
    throw new Error("partMetadata parameter is not supported in Vertex AI.");
  return t;
}
function tZe(x) {
  const t = {},
    e = Z(x, ["retrievalConfig"]);
  e != null && N(t, ["retrievalConfig"], e);
  const n = Z(x, ["functionCallingConfig"]);
  n != null && N(t, ["functionCallingConfig"], Sge(n));
  const a = Z(x, ["includeServerSideToolInvocations"]);
  return (a != null && N(t, ["includeServerSideToolInvocations"], a), t);
}
function xZe(x) {
  const t = {},
    e = Z(x, ["retrievalConfig"]);
  e != null && N(t, ["retrievalConfig"], e);
  const n = Z(x, ["functionCallingConfig"]);
  if (
    (n != null && N(t, ["functionCallingConfig"], n),
    Z(x, ["includeServerSideToolInvocations"]) !== void 0)
  )
    throw new Error(
      "includeServerSideToolInvocations parameter is not supported in Vertex AI.",
    );
  return t;
}
function nZe(x) {
  const t = {};
  if (Z(x, ["retrieval"]) !== void 0)
    throw new Error("retrieval parameter is not supported in Gemini API.");
  const e = Z(x, ["computerUse"]);
  e != null && N(t, ["computerUse"], e);
  const n = Z(x, ["fileSearch"]);
  n != null && N(t, ["fileSearch"], n);
  const a = Z(x, ["googleSearch"]);
  a != null && N(t, ["googleSearch"], Bge(a));
  const s = Z(x, ["googleMaps"]);
  s != null && N(t, ["googleMaps"], jge(s));
  const c = Z(x, ["codeExecution"]);
  if (
    (c != null && N(t, ["codeExecution"], c),
    Z(x, ["enterpriseWebSearch"]) !== void 0)
  )
    throw new Error(
      "enterpriseWebSearch parameter is not supported in Gemini API.",
    );
  const i = Z(x, ["functionDeclarations"]);
  if (i != null) {
    let b = i;
    (Array.isArray(b) && (b = b.map((I) => I)),
      N(t, ["functionDeclarations"], b));
  }
  const r = Z(x, ["googleSearchRetrieval"]);
  if (
    (r != null && N(t, ["googleSearchRetrieval"], r),
    Z(x, ["parallelAiSearch"]) !== void 0)
  )
    throw new Error(
      "parallelAiSearch parameter is not supported in Gemini API.",
    );
  const d = Z(x, ["urlContext"]);
  d != null && N(t, ["urlContext"], d);
  const h = Z(x, ["mcpServers"]);
  if (h != null) {
    let b = h;
    (Array.isArray(b) && (b = b.map((I) => I)), N(t, ["mcpServers"], b));
  }
  return t;
}
function aZe(x) {
  const t = {},
    e = Z(x, ["retrieval"]);
  e != null && N(t, ["retrieval"], e);
  const n = Z(x, ["computerUse"]);
  if ((n != null && N(t, ["computerUse"], n), Z(x, ["fileSearch"]) !== void 0))
    throw new Error("fileSearch parameter is not supported in Vertex AI.");
  const a = Z(x, ["googleSearch"]);
  a != null && N(t, ["googleSearch"], a);
  const s = Z(x, ["googleMaps"]);
  s != null && N(t, ["googleMaps"], s);
  const c = Z(x, ["codeExecution"]);
  c != null && N(t, ["codeExecution"], c);
  const i = Z(x, ["enterpriseWebSearch"]);
  i != null && N(t, ["enterpriseWebSearch"], i);
  const r = Z(x, ["functionDeclarations"]);
  if (r != null) {
    let I = r;
    (Array.isArray(I) && (I = I.map((G) => Uge(G))),
      N(t, ["functionDeclarations"], I));
  }
  const d = Z(x, ["googleSearchRetrieval"]);
  d != null && N(t, ["googleSearchRetrieval"], d);
  const h = Z(x, ["parallelAiSearch"]);
  h != null && N(t, ["parallelAiSearch"], h);
  const b = Z(x, ["urlContext"]);
  if ((b != null && N(t, ["urlContext"], b), Z(x, ["mcpServers"]) !== void 0))
    throw new Error("mcpServers parameter is not supported in Vertex AI.");
  return t;
}
function sZe(x, t) {
  const e = {},
    n = Z(x, ["ttl"]);
  t !== void 0 && n != null && N(t, ["ttl"], n);
  const a = Z(x, ["expireTime"]);
  return (t !== void 0 && a != null && N(t, ["expireTime"], a), e);
}
function lZe(x, t) {
  const e = {},
    n = Z(x, ["ttl"]);
  t !== void 0 && n != null && N(t, ["ttl"], n);
  const a = Z(x, ["expireTime"]);
  return (t !== void 0 && a != null && N(t, ["expireTime"], a), e);
}
function cZe(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  n != null && N(e, ["_url", "name"], jr(x, n));
  const a = Z(t, ["config"]);
  return (a != null && sZe(a, e), e);
}
function iZe(x, t) {
  const e = {},
    n = Z(t, ["name"]);
  n != null && N(e, ["_url", "name"], jr(x, n));
  const a = Z(t, ["config"]);
  return (a != null && lZe(a, e), e);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class oZe extends Mr {
  constructor(t) {
    (super(),
      (this.apiClient = t),
      (this.list = async (e = {}) =>
        new Th(
          Jr.PAGED_ITEM_CACHED_CONTENTS,
          (n) => this.listInternal(n),
          await this.listInternal(e),
          e,
        )));
  }
  async create(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Age(this.apiClient, t);
      return (
        (i = k0("cachedContents", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => h)
      );
    } else {
      const d = kge(this.apiClient, t);
      return (
        (i = k0("cachedContents", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => h)
      );
    }
  }
  async get(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Mge(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => h)
      );
    } else {
      const d = Tge(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => h)
      );
    }
  }
  async delete(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Qge(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "DELETE",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = _ge(h),
            I = new tz();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = Hge(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "DELETE",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = Jge(h),
            I = new tz();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async update(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = iZe(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "PATCH",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => h)
      );
    } else {
      const d = cZe(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "PATCH",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => h)
      );
    }
  }
  async listInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Oge(t);
      return (
        (i = k0("cachedContents", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = qge(h),
            I = new xz();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = Pge(t);
      return (
        (i = k0("cachedContents", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = Dge(h),
            I = new xz();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
}
function I3(x, t) {
  var e = {};
  for (var n in x)
    Object.prototype.hasOwnProperty.call(x, n) &&
      t.indexOf(n) < 0 &&
      (e[n] = x[n]);
  if (x != null && typeof Object.getOwnPropertySymbols == "function")
    for (var a = 0, n = Object.getOwnPropertySymbols(x); a < n.length; a++)
      t.indexOf(n[a]) < 0 &&
        Object.prototype.propertyIsEnumerable.call(x, n[a]) &&
        (e[n[a]] = x[n[a]]);
  return e;
}
function rz(x) {
  var t = typeof Symbol == "function" && Symbol.iterator,
    e = t && x[t],
    n = 0;
  if (e) return e.call(x);
  if (x && typeof x.length == "number")
    return {
      next: function () {
        return (
          x && n >= x.length && (x = void 0),
          { value: x && x[n++], done: !x }
        );
      },
    };
  throw new TypeError(
    t ? "Object is not iterable." : "Symbol.iterator is not defined.",
  );
}
function Mt(x) {
  return this instanceof Mt ? ((this.v = x), this) : new Mt(x);
}
function xi(x, t, e) {
  if (!Symbol.asyncIterator)
    throw new TypeError("Symbol.asyncIterator is not defined.");
  var n = e.apply(x, t || []),
    a,
    s = [];
  return (
    (a = Object.create(
      (typeof AsyncIterator == "function" ? AsyncIterator : Object).prototype,
    )),
    i("next"),
    i("throw"),
    i("return", c),
    (a[Symbol.asyncIterator] = function () {
      return this;
    }),
    a
  );
  function c(G) {
    return function (f) {
      return Promise.resolve(f).then(G, b);
    };
  }
  function i(G, f) {
    n[G] &&
      ((a[G] = function (W) {
        return new Promise(function (V, v) {
          s.push([G, W, V, v]) > 1 || r(G, W);
        });
      }),
      f && (a[G] = f(a[G])));
  }
  function r(G, f) {
    try {
      d(n[G](f));
    } catch (W) {
      I(s[0][3], W);
    }
  }
  function d(G) {
    G.value instanceof Mt
      ? Promise.resolve(G.value.v).then(h, b)
      : I(s[0][2], G);
  }
  function h(G) {
    r("next", G);
  }
  function b(G) {
    r("throw", G);
  }
  function I(G, f) {
    (G(f), s.shift(), s.length && r(s[0][0], s[0][1]));
  }
}
function ni(x) {
  if (!Symbol.asyncIterator)
    throw new TypeError("Symbol.asyncIterator is not defined.");
  var t = x[Symbol.asyncIterator],
    e;
  return t
    ? t.call(x)
    : ((x = typeof rz == "function" ? rz(x) : x[Symbol.iterator]()),
      (e = {}),
      n("next"),
      n("throw"),
      n("return"),
      (e[Symbol.asyncIterator] = function () {
        return this;
      }),
      e);
  function n(s) {
    e[s] =
      x[s] &&
      function (c) {
        return new Promise(function (i, r) {
          ((c = x[s](c)), a(i, r, c.done, c.value));
        });
      };
  }
  function a(s, c, i, r) {
    Promise.resolve(r).then(function (d) {
      s({ value: d, done: i });
    }, c);
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function rZe(x) {
  var t;
  if (x.candidates == null || x.candidates.length === 0) return !1;
  const e = (t = x.candidates[0]) === null || t === void 0 ? void 0 : t.content;
  return e === void 0 ? !1 : Kxe(e);
}
function Kxe(x) {
  if (x.parts === void 0 || x.parts.length === 0) return !1;
  for (const t of x.parts)
    if (t === void 0 || Object.keys(t).length === 0) return !1;
  return !0;
}
function dZe(x) {
  if (x.length !== 0) {
    for (const t of x)
      if (t.role !== "user" && t.role !== "model")
        throw new Error(`Role must be user or model, but got ${t.role}.`);
  }
}
function dz(x) {
  if (x === void 0 || x.length === 0) return [];
  const t = [],
    e = x.length;
  let n = 0;
  for (; n < e;)
    if (x[n].role === "user") (t.push(x[n]), n++);
    else {
      const a = [];
      let s = !0;
      for (; n < e && x[n].role === "model";)
        (a.push(x[n]), s && !Kxe(x[n]) && (s = !1), n++);
      s ? t.push(...a) : t.pop();
    }
  return t;
}
class uZe {
  constructor(t, e) {
    ((this.modelsModule = t), (this.apiClient = e));
  }
  create(t) {
    return new hZe(
      this.apiClient,
      this.modelsModule,
      t.model,
      t.config,
      structuredClone(t.history),
    );
  }
}
class hZe {
  constructor(t, e, n, a = {}, s = []) {
    ((this.apiClient = t),
      (this.modelsModule = e),
      (this.model = n),
      (this.config = a),
      (this.history = s),
      (this.sendPromise = Promise.resolve()),
      dZe(s));
  }
  async sendMessage(t) {
    var e;
    await this.sendPromise;
    const n = Vs(t.message),
      a = this.modelsModule.generateContent({
        model: this.model,
        contents: this.getHistory(!0).concat(n),
        config: (e = t.config) !== null && e !== void 0 ? e : this.config,
      });
    return (
      (this.sendPromise = (async () => {
        var s, c, i;
        const r = await a,
          d =
            (c =
              (s = r.candidates) === null || s === void 0 ? void 0 : s[0]) ===
              null || c === void 0
              ? void 0
              : c.content,
          h = r.automaticFunctionCallingHistory,
          b = this.getHistory(!0).length;
        let I = [];
        h != null && (I = (i = h.slice(b)) !== null && i !== void 0 ? i : []);
        const G = d ? [d] : [];
        this.recordHistory(n, G, I);
      })()),
      await this.sendPromise.catch(() => {
        this.sendPromise = Promise.resolve();
      }),
      a
    );
  }
  async sendMessageStream(t) {
    var e;
    await this.sendPromise;
    const n = Vs(t.message),
      a = this.modelsModule.generateContentStream({
        model: this.model,
        contents: this.getHistory(!0).concat(n),
        config: (e = t.config) !== null && e !== void 0 ? e : this.config,
      });
    this.sendPromise = a.then(() => {}).catch(() => {});
    const s = await a;
    return this.processStreamResponse(s, n);
  }
  getHistory(t = !1) {
    const e = t ? dz(this.history) : this.history;
    return structuredClone(e);
  }
  processStreamResponse(t, e) {
    return xi(this, arguments, function* () {
      var a, s, c, i, r, d;
      const h = [];
      try {
        for (
          var b = !0, I = ni(t), G;
          (G = yield Mt(I.next())), (a = G.done), !a;
          b = !0
        ) {
          ((i = G.value), (b = !1));
          const f = i;
          if (rZe(f)) {
            const W =
              (d =
                (r = f.candidates) === null || r === void 0 ? void 0 : r[0]) ===
                null || d === void 0
                ? void 0
                : d.content;
            W !== void 0 && h.push(W);
          }
          yield yield Mt(f);
        }
      } catch (f) {
        s = { error: f };
      } finally {
        try {
          !b && !a && (c = I.return) && (yield Mt(c.call(I)));
        } finally {
          if (s) throw s.error;
        }
      }
      this.recordHistory(e, h);
    });
  }
  recordHistory(t, e, n) {
    let a = [];
    (e.length > 0 && e.every((s) => s.role !== void 0)
      ? (a = e)
      : a.push({ role: "model", parts: [] }),
      n && n.length > 0 ? this.history.push(...dz(n)) : this.history.push(t),
      this.history.push(...a));
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class SF extends Error {
  constructor(t) {
    (super(t.message),
      (this.name = "ApiError"),
      (this.status = t.status),
      Object.setPrototypeOf(this, SF.prototype));
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function IZe(x) {
  const t = {},
    e = Z(x, ["file"]);
  return (e != null && N(t, ["file"], e), t);
}
function bZe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  return (e != null && N(t, ["sdkHttpResponse"], e), t);
}
function mZe(x) {
  const t = {},
    e = Z(x, ["name"]);
  return (e != null && N(t, ["_url", "file"], Sxe(e)), t);
}
function pZe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  return (e != null && N(t, ["sdkHttpResponse"], e), t);
}
function fZe(x) {
  const t = {},
    e = Z(x, ["name"]);
  return (e != null && N(t, ["_url", "file"], Sxe(e)), t);
}
function GZe(x) {
  const t = {},
    e = Z(x, ["uris"]);
  return (e != null && N(t, ["uris"], e), t);
}
function gZe(x, t) {
  const e = {},
    n = Z(x, ["pageSize"]);
  t !== void 0 && n != null && N(t, ["_query", "pageSize"], n);
  const a = Z(x, ["pageToken"]);
  return (t !== void 0 && a != null && N(t, ["_query", "pageToken"], a), e);
}
function ZZe(x) {
  const t = {},
    e = Z(x, ["config"]);
  return (e != null && gZe(e, t), t);
}
function yZe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["nextPageToken"]);
  n != null && N(t, ["nextPageToken"], n);
  const a = Z(x, ["files"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)), N(t, ["files"], s));
  }
  return t;
}
function NZe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["files"]);
  if (n != null) {
    let a = n;
    (Array.isArray(a) && (a = a.map((s) => s)), N(t, ["files"], a));
  }
  return t;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class WZe extends Mr {
  constructor(t) {
    (super(),
      (this.apiClient = t),
      (this.list = async (e = {}) =>
        new Th(
          Jr.PAGED_ITEM_FILES,
          (n) => this.listInternal(n),
          await this.listInternal(e),
          e,
        )));
  }
  async upload(t) {
    if (this.apiClient.isVertexAI())
      throw new Error(
        "Vertex AI does not support uploading files. You can share files through a GCS bucket.",
      );
    return this.apiClient.uploadFile(t.file, t.config).then((e) => e);
  }
  async download(t) {
    await this.apiClient.downloadFile(t);
  }
  async registerFiles(t) {
    throw new Error("registerFiles is only supported in Node.js environments.");
  }
  async _registerFiles(t) {
    return this.registerFilesInternal(t);
  }
  async listInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = ZZe(t);
      return (
        (s = k0("files", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) =>
            r.json().then((d) => {
              const h = d;
              return ((h.sdkHttpResponse = { headers: r.headers }), h);
            }),
          )),
        a.then((r) => {
          const d = yZe(r),
            h = new gGe();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
  async createInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = IZe(t);
      return (
        (s = k0("upload/v1beta/files", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = bZe(r),
            h = new ZGe();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
  async get(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = fZe(t);
      return (
        (s = k0("files/{file}", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => r)
      );
    }
  }
  async delete(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = mZe(t);
      return (
        (s = k0("files/{file}", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "DELETE",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) =>
            r.json().then((d) => {
              const h = d;
              return ((h.sdkHttpResponse = { headers: r.headers }), h);
            }),
          )),
        a.then((r) => {
          const d = pZe(r),
            h = new yGe();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
  async registerFilesInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = GZe(t);
      return (
        (s = k0("files:register", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = NZe(r),
            h = new NGe();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function uz(x) {
  const t = {};
  if (Z(x, ["languageCodes"]) !== void 0)
    throw new Error("languageCodes parameter is not supported in Gemini API.");
  return t;
}
function wZe(x) {
  const t = {},
    e = Z(x, ["apiKey"]);
  if ((e != null && N(t, ["apiKey"], e), Z(x, ["apiKeyConfig"]) !== void 0))
    throw new Error("apiKeyConfig parameter is not supported in Gemini API.");
  if (Z(x, ["authType"]) !== void 0)
    throw new Error("authType parameter is not supported in Gemini API.");
  if (Z(x, ["googleServiceAccountConfig"]) !== void 0)
    throw new Error(
      "googleServiceAccountConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["httpBasicAuthConfig"]) !== void 0)
    throw new Error(
      "httpBasicAuthConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["oauthConfig"]) !== void 0)
    throw new Error("oauthConfig parameter is not supported in Gemini API.");
  if (Z(x, ["oidcConfig"]) !== void 0)
    throw new Error("oidcConfig parameter is not supported in Gemini API.");
  return t;
}
function XN(x) {
  const t = {},
    e = Z(x, ["data"]);
  if ((e != null && N(t, ["data"], e), Z(x, ["displayName"]) !== void 0))
    throw new Error("displayName parameter is not supported in Gemini API.");
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function VZe(x) {
  const t = {},
    e = Z(x, ["parts"]);
  if (e != null) {
    let a = e;
    (Array.isArray(a) && (a = a.map((s) => MZe(s))), N(t, ["parts"], a));
  }
  const n = Z(x, ["role"]);
  return (n != null && N(t, ["role"], n), t);
}
function RZe(x) {
  const t = {},
    e = Z(x, ["parts"]);
  if (e != null) {
    let a = e;
    (Array.isArray(a) && (a = a.map((s) => jZe(s))), N(t, ["parts"], a));
  }
  const n = Z(x, ["role"]);
  return (n != null && N(t, ["role"], n), t);
}
function vZe(x) {
  const t = {};
  if (Z(x, ["displayName"]) !== void 0)
    throw new Error("displayName parameter is not supported in Gemini API.");
  const e = Z(x, ["fileUri"]);
  e != null && N(t, ["fileUri"], e);
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function XZe(x) {
  const t = {},
    e = Z(x, ["id"]);
  e != null && N(t, ["id"], e);
  const n = Z(x, ["args"]);
  n != null && N(t, ["args"], n);
  const a = Z(x, ["name"]);
  if ((a != null && N(t, ["name"], a), Z(x, ["partialArgs"]) !== void 0))
    throw new Error("partialArgs parameter is not supported in Gemini API.");
  if (Z(x, ["willContinue"]) !== void 0)
    throw new Error("willContinue parameter is not supported in Gemini API.");
  return t;
}
function FZe(x) {
  const t = {},
    e = Z(x, ["description"]);
  e != null && N(t, ["description"], e);
  const n = Z(x, ["name"]);
  n != null && N(t, ["name"], n);
  const a = Z(x, ["parameters"]);
  a != null && N(t, ["parameters"], a);
  const s = Z(x, ["parametersJsonSchema"]);
  s != null && N(t, ["parametersJsonSchema"], s);
  const c = Z(x, ["response"]);
  c != null && N(t, ["response"], c);
  const i = Z(x, ["responseJsonSchema"]);
  if (
    (i != null && N(t, ["responseJsonSchema"], i),
    Z(x, ["behavior"]) !== void 0)
  )
    throw new Error("behavior parameter is not supported in Vertex AI.");
  return t;
}
function EZe(x) {
  const t = {},
    e = Z(x, ["modelSelectionConfig"]);
  e != null && N(t, ["modelConfig"], e);
  const n = Z(x, ["responseJsonSchema"]);
  n != null && N(t, ["responseJsonSchema"], n);
  const a = Z(x, ["audioTimestamp"]);
  a != null && N(t, ["audioTimestamp"], a);
  const s = Z(x, ["candidateCount"]);
  s != null && N(t, ["candidateCount"], s);
  const c = Z(x, ["enableAffectiveDialog"]);
  c != null && N(t, ["enableAffectiveDialog"], c);
  const i = Z(x, ["frequencyPenalty"]);
  i != null && N(t, ["frequencyPenalty"], i);
  const r = Z(x, ["logprobs"]);
  r != null && N(t, ["logprobs"], r);
  const d = Z(x, ["maxOutputTokens"]);
  d != null && N(t, ["maxOutputTokens"], d);
  const h = Z(x, ["mediaResolution"]);
  h != null && N(t, ["mediaResolution"], h);
  const b = Z(x, ["presencePenalty"]);
  b != null && N(t, ["presencePenalty"], b);
  const I = Z(x, ["responseLogprobs"]);
  I != null && N(t, ["responseLogprobs"], I);
  const G = Z(x, ["responseMimeType"]);
  G != null && N(t, ["responseMimeType"], G);
  const f = Z(x, ["responseModalities"]);
  f != null && N(t, ["responseModalities"], f);
  const W = Z(x, ["responseSchema"]);
  W != null && N(t, ["responseSchema"], W);
  const V = Z(x, ["routingConfig"]);
  V != null && N(t, ["routingConfig"], V);
  const v = Z(x, ["seed"]);
  v != null && N(t, ["seed"], v);
  const F = Z(x, ["speechConfig"]);
  F != null && N(t, ["speechConfig"], Pxe(F));
  const y = Z(x, ["stopSequences"]);
  y != null && N(t, ["stopSequences"], y);
  const X = Z(x, ["temperature"]);
  X != null && N(t, ["temperature"], X);
  const w = Z(x, ["thinkingConfig"]);
  w != null && N(t, ["thinkingConfig"], w);
  const R = Z(x, ["topK"]);
  R != null && N(t, ["topK"], R);
  const E = Z(x, ["topP"]);
  if (
    (E != null && N(t, ["topP"], E),
    Z(x, ["enableEnhancedCivicAnswers"]) !== void 0)
  )
    throw new Error(
      "enableEnhancedCivicAnswers parameter is not supported in Vertex AI.",
    );
  return t;
}
function YZe(x) {
  const t = {},
    e = Z(x, ["authConfig"]);
  e != null && N(t, ["authConfig"], wZe(e));
  const n = Z(x, ["enableWidget"]);
  return (n != null && N(t, ["enableWidget"], n), t);
}
function kZe(x) {
  const t = {},
    e = Z(x, ["searchTypes"]);
  if (
    (e != null && N(t, ["searchTypes"], e),
    Z(x, ["blockingConfidence"]) !== void 0)
  )
    throw new Error(
      "blockingConfidence parameter is not supported in Gemini API.",
    );
  if (Z(x, ["excludeDomains"]) !== void 0)
    throw new Error("excludeDomains parameter is not supported in Gemini API.");
  const n = Z(x, ["timeRangeFilter"]);
  return (n != null && N(t, ["timeRangeFilter"], n), t);
}
function AZe(x, t) {
  const e = {},
    n = Z(x, ["generationConfig"]);
  t !== void 0 && n != null && N(t, ["setup", "generationConfig"], n);
  const a = Z(x, ["responseModalities"]);
  t !== void 0 &&
    a != null &&
    N(t, ["setup", "generationConfig", "responseModalities"], a);
  const s = Z(x, ["temperature"]);
  t !== void 0 &&
    s != null &&
    N(t, ["setup", "generationConfig", "temperature"], s);
  const c = Z(x, ["topP"]);
  t !== void 0 && c != null && N(t, ["setup", "generationConfig", "topP"], c);
  const i = Z(x, ["topK"]);
  t !== void 0 && i != null && N(t, ["setup", "generationConfig", "topK"], i);
  const r = Z(x, ["maxOutputTokens"]);
  t !== void 0 &&
    r != null &&
    N(t, ["setup", "generationConfig", "maxOutputTokens"], r);
  const d = Z(x, ["mediaResolution"]);
  t !== void 0 &&
    d != null &&
    N(t, ["setup", "generationConfig", "mediaResolution"], d);
  const h = Z(x, ["seed"]);
  t !== void 0 && h != null && N(t, ["setup", "generationConfig", "seed"], h);
  const b = Z(x, ["speechConfig"]);
  t !== void 0 &&
    b != null &&
    N(t, ["setup", "generationConfig", "speechConfig"], T8(b));
  const I = Z(x, ["thinkingConfig"]);
  t !== void 0 &&
    I != null &&
    N(t, ["setup", "generationConfig", "thinkingConfig"], I);
  const G = Z(x, ["enableAffectiveDialog"]);
  t !== void 0 &&
    G != null &&
    N(t, ["setup", "generationConfig", "enableAffectiveDialog"], G);
  const f = Z(x, ["systemInstruction"]);
  t !== void 0 && f != null && N(t, ["setup", "systemInstruction"], VZe(Vs(f)));
  const W = Z(x, ["tools"]);
  if (t !== void 0 && W != null) {
    let R = Tm(W);
    (Array.isArray(R) && (R = R.map((E) => PZe(Um(E)))),
      N(t, ["setup", "tools"], R));
  }
  const V = Z(x, ["sessionResumption"]);
  t !== void 0 && V != null && N(t, ["setup", "sessionResumption"], zZe(V));
  const v = Z(x, ["inputAudioTranscription"]);
  t !== void 0 &&
    v != null &&
    N(t, ["setup", "inputAudioTranscription"], uz(v));
  const F = Z(x, ["outputAudioTranscription"]);
  t !== void 0 &&
    F != null &&
    N(t, ["setup", "outputAudioTranscription"], uz(F));
  const y = Z(x, ["realtimeInputConfig"]);
  t !== void 0 && y != null && N(t, ["setup", "realtimeInputConfig"], y);
  const X = Z(x, ["contextWindowCompression"]);
  t !== void 0 && X != null && N(t, ["setup", "contextWindowCompression"], X);
  const w = Z(x, ["proactivity"]);
  if (
    (t !== void 0 && w != null && N(t, ["setup", "proactivity"], w),
    Z(x, ["explicitVadSignal"]) !== void 0)
  )
    throw new Error(
      "explicitVadSignal parameter is not supported in Gemini API.",
    );
  return e;
}
function HZe(x, t) {
  const e = {},
    n = Z(x, ["generationConfig"]);
  t !== void 0 && n != null && N(t, ["setup", "generationConfig"], EZe(n));
  const a = Z(x, ["responseModalities"]);
  t !== void 0 &&
    a != null &&
    N(t, ["setup", "generationConfig", "responseModalities"], a);
  const s = Z(x, ["temperature"]);
  t !== void 0 &&
    s != null &&
    N(t, ["setup", "generationConfig", "temperature"], s);
  const c = Z(x, ["topP"]);
  t !== void 0 && c != null && N(t, ["setup", "generationConfig", "topP"], c);
  const i = Z(x, ["topK"]);
  t !== void 0 && i != null && N(t, ["setup", "generationConfig", "topK"], i);
  const r = Z(x, ["maxOutputTokens"]);
  t !== void 0 &&
    r != null &&
    N(t, ["setup", "generationConfig", "maxOutputTokens"], r);
  const d = Z(x, ["mediaResolution"]);
  t !== void 0 &&
    d != null &&
    N(t, ["setup", "generationConfig", "mediaResolution"], d);
  const h = Z(x, ["seed"]);
  t !== void 0 && h != null && N(t, ["setup", "generationConfig", "seed"], h);
  const b = Z(x, ["speechConfig"]);
  t !== void 0 &&
    b != null &&
    N(t, ["setup", "generationConfig", "speechConfig"], Pxe(T8(b)));
  const I = Z(x, ["thinkingConfig"]);
  t !== void 0 &&
    I != null &&
    N(t, ["setup", "generationConfig", "thinkingConfig"], I);
  const G = Z(x, ["enableAffectiveDialog"]);
  t !== void 0 &&
    G != null &&
    N(t, ["setup", "generationConfig", "enableAffectiveDialog"], G);
  const f = Z(x, ["systemInstruction"]);
  t !== void 0 && f != null && N(t, ["setup", "systemInstruction"], RZe(Vs(f)));
  const W = Z(x, ["tools"]);
  if (t !== void 0 && W != null) {
    let E = Tm(W);
    (Array.isArray(E) && (E = E.map((Y) => OZe(Um(Y)))),
      N(t, ["setup", "tools"], E));
  }
  const V = Z(x, ["sessionResumption"]);
  t !== void 0 && V != null && N(t, ["setup", "sessionResumption"], V);
  const v = Z(x, ["inputAudioTranscription"]);
  t !== void 0 && v != null && N(t, ["setup", "inputAudioTranscription"], v);
  const F = Z(x, ["outputAudioTranscription"]);
  t !== void 0 && F != null && N(t, ["setup", "outputAudioTranscription"], F);
  const y = Z(x, ["realtimeInputConfig"]);
  t !== void 0 && y != null && N(t, ["setup", "realtimeInputConfig"], y);
  const X = Z(x, ["contextWindowCompression"]);
  t !== void 0 && X != null && N(t, ["setup", "contextWindowCompression"], X);
  const w = Z(x, ["proactivity"]);
  t !== void 0 && w != null && N(t, ["setup", "proactivity"], w);
  const R = Z(x, ["explicitVadSignal"]);
  return (
    t !== void 0 && R != null && N(t, ["setup", "explicitVadSignal"], R),
    e
  );
}
function QZe(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["setup", "model"], tn(x, n));
  const a = Z(t, ["config"]);
  return (a != null && N(e, ["config"], AZe(a, e)), e);
}
function JZe(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["setup", "model"], tn(x, n));
  const a = Z(t, ["config"]);
  return (a != null && N(e, ["config"], HZe(a, e)), e);
}
function _Ze(x) {
  const t = {},
    e = Z(x, ["musicGenerationConfig"]);
  return (e != null && N(t, ["musicGenerationConfig"], e), t);
}
function LZe(x) {
  const t = {},
    e = Z(x, ["weightedPrompts"]);
  if (e != null) {
    let n = e;
    (Array.isArray(n) && (n = n.map((a) => a)), N(t, ["weightedPrompts"], n));
  }
  return t;
}
function CZe(x) {
  const t = {},
    e = Z(x, ["media"]);
  if (e != null) {
    let d = Qxe(e);
    (Array.isArray(d) && (d = d.map((h) => XN(h))), N(t, ["mediaChunks"], d));
  }
  const n = Z(x, ["audio"]);
  n != null && N(t, ["audio"], XN(_xe(n)));
  const a = Z(x, ["audioStreamEnd"]);
  a != null && N(t, ["audioStreamEnd"], a);
  const s = Z(x, ["video"]);
  s != null && N(t, ["video"], XN(Jxe(s)));
  const c = Z(x, ["text"]);
  c != null && N(t, ["text"], c);
  const i = Z(x, ["activityStart"]);
  i != null && N(t, ["activityStart"], i);
  const r = Z(x, ["activityEnd"]);
  return (r != null && N(t, ["activityEnd"], r), t);
}
function SZe(x) {
  const t = {},
    e = Z(x, ["media"]);
  if (e != null) {
    let d = Qxe(e);
    (Array.isArray(d) && (d = d.map((h) => h)), N(t, ["mediaChunks"], d));
  }
  const n = Z(x, ["audio"]);
  n != null && N(t, ["audio"], _xe(n));
  const a = Z(x, ["audioStreamEnd"]);
  a != null && N(t, ["audioStreamEnd"], a);
  const s = Z(x, ["video"]);
  s != null && N(t, ["video"], Jxe(s));
  const c = Z(x, ["text"]);
  c != null && N(t, ["text"], c);
  const i = Z(x, ["activityStart"]);
  i != null && N(t, ["activityStart"], i);
  const r = Z(x, ["activityEnd"]);
  return (r != null && N(t, ["activityEnd"], r), t);
}
function UZe(x) {
  const t = {},
    e = Z(x, ["setupComplete"]);
  e != null && N(t, ["setupComplete"], e);
  const n = Z(x, ["serverContent"]);
  n != null && N(t, ["serverContent"], n);
  const a = Z(x, ["toolCall"]);
  a != null && N(t, ["toolCall"], a);
  const s = Z(x, ["toolCallCancellation"]);
  s != null && N(t, ["toolCallCancellation"], s);
  const c = Z(x, ["usageMetadata"]);
  c != null && N(t, ["usageMetadata"], DZe(c));
  const i = Z(x, ["goAway"]);
  i != null && N(t, ["goAway"], i);
  const r = Z(x, ["sessionResumptionUpdate"]);
  r != null && N(t, ["sessionResumptionUpdate"], r);
  const d = Z(x, ["voiceActivityDetectionSignal"]);
  d != null && N(t, ["voiceActivityDetectionSignal"], d);
  const h = Z(x, ["voiceActivity"]);
  return (h != null && N(t, ["voiceActivity"], qZe(h)), t);
}
function TZe(x) {
  const t = {},
    e = Z(x, ["speakerVoiceConfigs"]);
  if (e != null) {
    let n = e;
    (Array.isArray(n) && (n = n.map((a) => KZe(a))),
      N(t, ["speakerVoiceConfigs"], n));
  }
  return t;
}
function MZe(x) {
  const t = {},
    e = Z(x, ["mediaResolution"]);
  e != null && N(t, ["mediaResolution"], e);
  const n = Z(x, ["codeExecutionResult"]);
  n != null && N(t, ["codeExecutionResult"], n);
  const a = Z(x, ["executableCode"]);
  a != null && N(t, ["executableCode"], a);
  const s = Z(x, ["fileData"]);
  s != null && N(t, ["fileData"], vZe(s));
  const c = Z(x, ["functionCall"]);
  c != null && N(t, ["functionCall"], XZe(c));
  const i = Z(x, ["functionResponse"]);
  i != null && N(t, ["functionResponse"], i);
  const r = Z(x, ["inlineData"]);
  r != null && N(t, ["inlineData"], XN(r));
  const d = Z(x, ["text"]);
  d != null && N(t, ["text"], d);
  const h = Z(x, ["thought"]);
  h != null && N(t, ["thought"], h);
  const b = Z(x, ["thoughtSignature"]);
  b != null && N(t, ["thoughtSignature"], b);
  const I = Z(x, ["videoMetadata"]);
  I != null && N(t, ["videoMetadata"], I);
  const G = Z(x, ["toolCall"]);
  G != null && N(t, ["toolCall"], G);
  const f = Z(x, ["toolResponse"]);
  f != null && N(t, ["toolResponse"], f);
  const W = Z(x, ["partMetadata"]);
  return (W != null && N(t, ["partMetadata"], W), t);
}
function jZe(x) {
  const t = {},
    e = Z(x, ["mediaResolution"]);
  e != null && N(t, ["mediaResolution"], e);
  const n = Z(x, ["codeExecutionResult"]);
  n != null && N(t, ["codeExecutionResult"], n);
  const a = Z(x, ["executableCode"]);
  a != null && N(t, ["executableCode"], a);
  const s = Z(x, ["fileData"]);
  s != null && N(t, ["fileData"], s);
  const c = Z(x, ["functionCall"]);
  c != null && N(t, ["functionCall"], c);
  const i = Z(x, ["functionResponse"]);
  i != null && N(t, ["functionResponse"], i);
  const r = Z(x, ["inlineData"]);
  r != null && N(t, ["inlineData"], r);
  const d = Z(x, ["text"]);
  d != null && N(t, ["text"], d);
  const h = Z(x, ["thought"]);
  h != null && N(t, ["thought"], h);
  const b = Z(x, ["thoughtSignature"]);
  b != null && N(t, ["thoughtSignature"], b);
  const I = Z(x, ["videoMetadata"]);
  if ((I != null && N(t, ["videoMetadata"], I), Z(x, ["toolCall"]) !== void 0))
    throw new Error("toolCall parameter is not supported in Vertex AI.");
  if (Z(x, ["toolResponse"]) !== void 0)
    throw new Error("toolResponse parameter is not supported in Vertex AI.");
  if (Z(x, ["partMetadata"]) !== void 0)
    throw new Error("partMetadata parameter is not supported in Vertex AI.");
  return t;
}
function BZe(x) {
  const t = {},
    e = Z(x, ["mimeType"]);
  e != null && N(t, ["mimeType"], e);
  const n = Z(x, ["voiceSampleAudio"]);
  return (n != null && N(t, ["voiceSampleAudio"], n), t);
}
function zZe(x) {
  const t = {},
    e = Z(x, ["handle"]);
  if ((e != null && N(t, ["handle"], e), Z(x, ["transparent"]) !== void 0))
    throw new Error("transparent parameter is not supported in Gemini API.");
  return t;
}
function KZe(x) {
  const t = {},
    e = Z(x, ["speaker"]);
  e != null && N(t, ["speaker"], e);
  const n = Z(x, ["voiceConfig"]);
  return (n != null && N(t, ["voiceConfig"], Oxe(n)), t);
}
function Pxe(x) {
  const t = {},
    e = Z(x, ["voiceConfig"]);
  e != null && N(t, ["voiceConfig"], Oxe(e));
  const n = Z(x, ["languageCode"]);
  n != null && N(t, ["languageCode"], n);
  const a = Z(x, ["multiSpeakerVoiceConfig"]);
  return (a != null && N(t, ["multiSpeakerVoiceConfig"], TZe(a)), t);
}
function PZe(x) {
  const t = {};
  if (Z(x, ["retrieval"]) !== void 0)
    throw new Error("retrieval parameter is not supported in Gemini API.");
  const e = Z(x, ["computerUse"]);
  e != null && N(t, ["computerUse"], e);
  const n = Z(x, ["fileSearch"]);
  n != null && N(t, ["fileSearch"], n);
  const a = Z(x, ["googleSearch"]);
  a != null && N(t, ["googleSearch"], kZe(a));
  const s = Z(x, ["googleMaps"]);
  s != null && N(t, ["googleMaps"], YZe(s));
  const c = Z(x, ["codeExecution"]);
  if (
    (c != null && N(t, ["codeExecution"], c),
    Z(x, ["enterpriseWebSearch"]) !== void 0)
  )
    throw new Error(
      "enterpriseWebSearch parameter is not supported in Gemini API.",
    );
  const i = Z(x, ["functionDeclarations"]);
  if (i != null) {
    let b = i;
    (Array.isArray(b) && (b = b.map((I) => I)),
      N(t, ["functionDeclarations"], b));
  }
  const r = Z(x, ["googleSearchRetrieval"]);
  if (
    (r != null && N(t, ["googleSearchRetrieval"], r),
    Z(x, ["parallelAiSearch"]) !== void 0)
  )
    throw new Error(
      "parallelAiSearch parameter is not supported in Gemini API.",
    );
  const d = Z(x, ["urlContext"]);
  d != null && N(t, ["urlContext"], d);
  const h = Z(x, ["mcpServers"]);
  if (h != null) {
    let b = h;
    (Array.isArray(b) && (b = b.map((I) => I)), N(t, ["mcpServers"], b));
  }
  return t;
}
function OZe(x) {
  const t = {},
    e = Z(x, ["retrieval"]);
  e != null && N(t, ["retrieval"], e);
  const n = Z(x, ["computerUse"]);
  if ((n != null && N(t, ["computerUse"], n), Z(x, ["fileSearch"]) !== void 0))
    throw new Error("fileSearch parameter is not supported in Vertex AI.");
  const a = Z(x, ["googleSearch"]);
  a != null && N(t, ["googleSearch"], a);
  const s = Z(x, ["googleMaps"]);
  s != null && N(t, ["googleMaps"], s);
  const c = Z(x, ["codeExecution"]);
  c != null && N(t, ["codeExecution"], c);
  const i = Z(x, ["enterpriseWebSearch"]);
  i != null && N(t, ["enterpriseWebSearch"], i);
  const r = Z(x, ["functionDeclarations"]);
  if (r != null) {
    let I = r;
    (Array.isArray(I) && (I = I.map((G) => FZe(G))),
      N(t, ["functionDeclarations"], I));
  }
  const d = Z(x, ["googleSearchRetrieval"]);
  d != null && N(t, ["googleSearchRetrieval"], d);
  const h = Z(x, ["parallelAiSearch"]);
  h != null && N(t, ["parallelAiSearch"], h);
  const b = Z(x, ["urlContext"]);
  if ((b != null && N(t, ["urlContext"], b), Z(x, ["mcpServers"]) !== void 0))
    throw new Error("mcpServers parameter is not supported in Vertex AI.");
  return t;
}
function DZe(x) {
  const t = {},
    e = Z(x, ["promptTokenCount"]);
  e != null && N(t, ["promptTokenCount"], e);
  const n = Z(x, ["cachedContentTokenCount"]);
  n != null && N(t, ["cachedContentTokenCount"], n);
  const a = Z(x, ["candidatesTokenCount"]);
  a != null && N(t, ["responseTokenCount"], a);
  const s = Z(x, ["toolUsePromptTokenCount"]);
  s != null && N(t, ["toolUsePromptTokenCount"], s);
  const c = Z(x, ["thoughtsTokenCount"]);
  c != null && N(t, ["thoughtsTokenCount"], c);
  const i = Z(x, ["totalTokenCount"]);
  i != null && N(t, ["totalTokenCount"], i);
  const r = Z(x, ["promptTokensDetails"]);
  if (r != null) {
    let G = r;
    (Array.isArray(G) && (G = G.map((f) => f)),
      N(t, ["promptTokensDetails"], G));
  }
  const d = Z(x, ["cacheTokensDetails"]);
  if (d != null) {
    let G = d;
    (Array.isArray(G) && (G = G.map((f) => f)),
      N(t, ["cacheTokensDetails"], G));
  }
  const h = Z(x, ["candidatesTokensDetails"]);
  if (h != null) {
    let G = h;
    (Array.isArray(G) && (G = G.map((f) => f)),
      N(t, ["responseTokensDetails"], G));
  }
  const b = Z(x, ["toolUsePromptTokensDetails"]);
  if (b != null) {
    let G = b;
    (Array.isArray(G) && (G = G.map((f) => f)),
      N(t, ["toolUsePromptTokensDetails"], G));
  }
  const I = Z(x, ["trafficType"]);
  return (I != null && N(t, ["trafficType"], I), t);
}
function qZe(x) {
  const t = {},
    e = Z(x, ["type"]);
  return (e != null && N(t, ["voiceActivityType"], e), t);
}
function Oxe(x) {
  const t = {},
    e = Z(x, ["replicatedVoiceConfig"]);
  e != null && N(t, ["replicatedVoiceConfig"], BZe(e));
  const n = Z(x, ["prebuiltVoiceConfig"]);
  return (n != null && N(t, ["prebuiltVoiceConfig"], n), t);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function $Ze(x, t) {
  const e = {},
    n = Z(x, ["apiKey"]);
  if ((n != null && N(e, ["apiKey"], n), Z(x, ["apiKeyConfig"]) !== void 0))
    throw new Error("apiKeyConfig parameter is not supported in Gemini API.");
  if (Z(x, ["authType"]) !== void 0)
    throw new Error("authType parameter is not supported in Gemini API.");
  if (Z(x, ["googleServiceAccountConfig"]) !== void 0)
    throw new Error(
      "googleServiceAccountConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["httpBasicAuthConfig"]) !== void 0)
    throw new Error(
      "httpBasicAuthConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["oauthConfig"]) !== void 0)
    throw new Error("oauthConfig parameter is not supported in Gemini API.");
  if (Z(x, ["oidcConfig"]) !== void 0)
    throw new Error("oidcConfig parameter is not supported in Gemini API.");
  return e;
}
function eye(x, t) {
  const e = {},
    n = Z(x, ["data"]);
  if ((n != null && N(e, ["data"], n), Z(x, ["displayName"]) !== void 0))
    throw new Error("displayName parameter is not supported in Gemini API.");
  const a = Z(x, ["mimeType"]);
  return (a != null && N(e, ["mimeType"], a), e);
}
function tye(x, t) {
  const e = {},
    n = Z(x, ["content"]);
  n != null && N(e, ["content"], n);
  const a = Z(x, ["citationMetadata"]);
  a != null && N(e, ["citationMetadata"], xye(a));
  const s = Z(x, ["tokenCount"]);
  s != null && N(e, ["tokenCount"], s);
  const c = Z(x, ["finishReason"]);
  c != null && N(e, ["finishReason"], c);
  const i = Z(x, ["groundingMetadata"]);
  i != null && N(e, ["groundingMetadata"], i);
  const r = Z(x, ["avgLogprobs"]);
  r != null && N(e, ["avgLogprobs"], r);
  const d = Z(x, ["index"]);
  d != null && N(e, ["index"], d);
  const h = Z(x, ["logprobsResult"]);
  h != null && N(e, ["logprobsResult"], h);
  const b = Z(x, ["safetyRatings"]);
  if (b != null) {
    let G = b;
    (Array.isArray(G) && (G = G.map((f) => f)), N(e, ["safetyRatings"], G));
  }
  const I = Z(x, ["urlContextMetadata"]);
  return (I != null && N(e, ["urlContextMetadata"], I), e);
}
function xye(x, t) {
  const e = {},
    n = Z(x, ["citationSources"]);
  if (n != null) {
    let a = n;
    (Array.isArray(a) && (a = a.map((s) => s)), N(e, ["citations"], a));
  }
  return e;
}
function nye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["contents"]);
  if (s != null) {
    let c = F2(s);
    (Array.isArray(c) && (c = c.map((i) => jm(i))), N(n, ["contents"], c));
  }
  return n;
}
function aye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["tokensInfo"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)), N(e, ["tokensInfo"], s));
  }
  return e;
}
function sye(x, t) {
  const e = {},
    n = Z(x, ["values"]);
  n != null && N(e, ["values"], n);
  const a = Z(x, ["statistics"]);
  return (a != null && N(e, ["statistics"], lye(a)), e);
}
function lye(x, t) {
  const e = {},
    n = Z(x, ["truncated"]);
  n != null && N(e, ["truncated"], n);
  const a = Z(x, ["token_count"]);
  return (a != null && N(e, ["tokenCount"], a), e);
}
function oZ(x, t) {
  const e = {},
    n = Z(x, ["parts"]);
  if (n != null) {
    let s = n;
    (Array.isArray(s) && (s = s.map((c) => m5e(c))), N(e, ["parts"], s));
  }
  const a = Z(x, ["role"]);
  return (a != null && N(e, ["role"], a), e);
}
function jm(x, t) {
  const e = {},
    n = Z(x, ["parts"]);
  if (n != null) {
    let s = n;
    (Array.isArray(s) && (s = s.map((c) => p5e(c))), N(e, ["parts"], s));
  }
  const a = Z(x, ["role"]);
  return (a != null && N(e, ["role"], a), e);
}
function cye(x, t) {
  const e = {},
    n = Z(x, ["controlType"]);
  n != null && N(e, ["controlType"], n);
  const a = Z(x, ["enableControlImageComputation"]);
  return (a != null && N(e, ["computeControl"], a), e);
}
function iye(x, t) {
  const e = {};
  if (Z(x, ["systemInstruction"]) !== void 0)
    throw new Error(
      "systemInstruction parameter is not supported in Gemini API.",
    );
  if (Z(x, ["tools"]) !== void 0)
    throw new Error("tools parameter is not supported in Gemini API.");
  if (Z(x, ["generationConfig"]) !== void 0)
    throw new Error(
      "generationConfig parameter is not supported in Gemini API.",
    );
  return e;
}
function oye(x, t, e) {
  const n = {},
    a = Z(x, ["systemInstruction"]);
  t !== void 0 && a != null && N(t, ["systemInstruction"], jm(Vs(a)));
  const s = Z(x, ["tools"]);
  if (t !== void 0 && s != null) {
    let i = s;
    (Array.isArray(i) && (i = i.map((r) => tne(r))), N(t, ["tools"], i));
  }
  const c = Z(x, ["generationConfig"]);
  return (t !== void 0 && c != null && N(t, ["generationConfig"], e5e(c)), n);
}
function rye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["contents"]);
  if (s != null) {
    let i = F2(s);
    (Array.isArray(i) && (i = i.map((r) => oZ(r))), N(n, ["contents"], i));
  }
  const c = Z(t, ["config"]);
  return (c != null && iye(c), n);
}
function dye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["contents"]);
  if (s != null) {
    let i = F2(s);
    (Array.isArray(i) && (i = i.map((r) => jm(r))), N(n, ["contents"], i));
  }
  const c = Z(t, ["config"]);
  return (c != null && oye(c, n), n);
}
function uye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["totalTokens"]);
  a != null && N(e, ["totalTokens"], a);
  const s = Z(x, ["cachedContentTokenCount"]);
  return (s != null && N(e, ["cachedContentTokenCount"], s), e);
}
function hye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["totalTokens"]);
  return (a != null && N(e, ["totalTokens"], a), e);
}
function Iye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  return (a != null && N(n, ["_url", "name"], tn(x, a)), n);
}
function bye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  return (a != null && N(n, ["_url", "name"], tn(x, a)), n);
}
function mye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  return (n != null && N(e, ["sdkHttpResponse"], n), e);
}
function pye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  return (n != null && N(e, ["sdkHttpResponse"], n), e);
}
function fye(x, t, e) {
  const n = {},
    a = Z(x, ["outputGcsUri"]);
  t !== void 0 && a != null && N(t, ["parameters", "storageUri"], a);
  const s = Z(x, ["negativePrompt"]);
  t !== void 0 && s != null && N(t, ["parameters", "negativePrompt"], s);
  const c = Z(x, ["numberOfImages"]);
  t !== void 0 && c != null && N(t, ["parameters", "sampleCount"], c);
  const i = Z(x, ["aspectRatio"]);
  t !== void 0 && i != null && N(t, ["parameters", "aspectRatio"], i);
  const r = Z(x, ["guidanceScale"]);
  t !== void 0 && r != null && N(t, ["parameters", "guidanceScale"], r);
  const d = Z(x, ["seed"]);
  t !== void 0 && d != null && N(t, ["parameters", "seed"], d);
  const h = Z(x, ["safetyFilterLevel"]);
  t !== void 0 && h != null && N(t, ["parameters", "safetySetting"], h);
  const b = Z(x, ["personGeneration"]);
  t !== void 0 && b != null && N(t, ["parameters", "personGeneration"], b);
  const I = Z(x, ["includeSafetyAttributes"]);
  t !== void 0 &&
    I != null &&
    N(t, ["parameters", "includeSafetyAttributes"], I);
  const G = Z(x, ["includeRaiReason"]);
  t !== void 0 && G != null && N(t, ["parameters", "includeRaiReason"], G);
  const f = Z(x, ["language"]);
  t !== void 0 && f != null && N(t, ["parameters", "language"], f);
  const W = Z(x, ["outputMimeType"]);
  t !== void 0 &&
    W != null &&
    N(t, ["parameters", "outputOptions", "mimeType"], W);
  const V = Z(x, ["outputCompressionQuality"]);
  t !== void 0 &&
    V != null &&
    N(t, ["parameters", "outputOptions", "compressionQuality"], V);
  const v = Z(x, ["addWatermark"]);
  t !== void 0 && v != null && N(t, ["parameters", "addWatermark"], v);
  const F = Z(x, ["labels"]);
  t !== void 0 && F != null && N(t, ["labels"], F);
  const y = Z(x, ["editMode"]);
  t !== void 0 && y != null && N(t, ["parameters", "editMode"], y);
  const X = Z(x, ["baseSteps"]);
  return (
    t !== void 0 &&
      X != null &&
      N(t, ["parameters", "editConfig", "baseSteps"], X),
    n
  );
}
function Gye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["prompt"]);
  s != null && N(n, ["instances[0]", "prompt"], s);
  const c = Z(t, ["referenceImages"]);
  if (c != null) {
    let r = c;
    (Array.isArray(r) && (r = r.map((d) => N5e(d))),
      N(n, ["instances[0]", "referenceImages"], r));
  }
  const i = Z(t, ["config"]);
  return (i != null && fye(i, n), n);
}
function gye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["predictions"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => UF(c))),
      N(e, ["generatedImages"], s));
  }
  return e;
}
function Zye(x, t, e) {
  const n = {},
    a = Z(x, ["taskType"]);
  t !== void 0 && a != null && N(t, ["requests[]", "taskType"], a);
  const s = Z(x, ["title"]);
  t !== void 0 && s != null && N(t, ["requests[]", "title"], s);
  const c = Z(x, ["outputDimensionality"]);
  if (
    (t !== void 0 &&
      c != null &&
      N(t, ["requests[]", "outputDimensionality"], c),
    Z(x, ["mimeType"]) !== void 0)
  )
    throw new Error("mimeType parameter is not supported in Gemini API.");
  if (Z(x, ["autoTruncate"]) !== void 0)
    throw new Error("autoTruncate parameter is not supported in Gemini API.");
  return n;
}
function yye(x, t, e) {
  const n = {};
  let a = Z(e, ["embeddingApiType"]);
  if ((a === void 0 && (a = "PREDICT"), a === "PREDICT")) {
    const d = Z(x, ["taskType"]);
    t !== void 0 && d != null && N(t, ["instances[]", "task_type"], d);
  } else if (a === "EMBED_CONTENT") {
    const d = Z(x, ["taskType"]);
    t !== void 0 && d != null && N(t, ["taskType"], d);
  }
  let s = Z(e, ["embeddingApiType"]);
  if ((s === void 0 && (s = "PREDICT"), s === "PREDICT")) {
    const d = Z(x, ["title"]);
    t !== void 0 && d != null && N(t, ["instances[]", "title"], d);
  } else if (s === "EMBED_CONTENT") {
    const d = Z(x, ["title"]);
    t !== void 0 && d != null && N(t, ["title"], d);
  }
  let c = Z(e, ["embeddingApiType"]);
  if ((c === void 0 && (c = "PREDICT"), c === "PREDICT")) {
    const d = Z(x, ["outputDimensionality"]);
    t !== void 0 &&
      d != null &&
      N(t, ["parameters", "outputDimensionality"], d);
  } else if (c === "EMBED_CONTENT") {
    const d = Z(x, ["outputDimensionality"]);
    t !== void 0 && d != null && N(t, ["outputDimensionality"], d);
  }
  let i = Z(e, ["embeddingApiType"]);
  if ((i === void 0 && (i = "PREDICT"), i === "PREDICT")) {
    const d = Z(x, ["mimeType"]);
    t !== void 0 && d != null && N(t, ["instances[]", "mimeType"], d);
  }
  let r = Z(e, ["embeddingApiType"]);
  if ((r === void 0 && (r = "PREDICT"), r === "PREDICT")) {
    const d = Z(x, ["autoTruncate"]);
    t !== void 0 && d != null && N(t, ["parameters", "autoTruncate"], d);
  } else if (r === "EMBED_CONTENT") {
    const d = Z(x, ["autoTruncate"]);
    t !== void 0 && d != null && N(t, ["autoTruncate"], d);
  }
  return n;
}
function Nye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["contents"]);
  if (s != null) {
    let d = C8(x, s);
    (Array.isArray(d) && (d = d.map((h) => h)),
      N(n, ["requests[]", "content"], d));
  }
  const c = Z(t, ["content"]);
  c != null && oZ(Vs(c));
  const i = Z(t, ["config"]);
  i != null && Zye(i, n);
  const r = Z(t, ["model"]);
  return (r !== void 0 && N(n, ["requests[]", "model"], tn(x, r)), n);
}
function Wye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  let s = Z(e, ["embeddingApiType"]);
  if ((s === void 0 && (s = "PREDICT"), s === "PREDICT")) {
    const r = Z(t, ["contents"]);
    if (r != null) {
      let d = C8(x, r);
      (Array.isArray(d) && (d = d.map((h) => h)),
        N(n, ["instances[]", "content"], d));
    }
  }
  let c = Z(e, ["embeddingApiType"]);
  if ((c === void 0 && (c = "PREDICT"), c === "EMBED_CONTENT")) {
    const r = Z(t, ["content"]);
    r != null && N(n, ["content"], jm(Vs(r)));
  }
  const i = Z(t, ["config"]);
  return (i != null && yye(i, n, e), n);
}
function wye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["embeddings"]);
  if (a != null) {
    let c = a;
    (Array.isArray(c) && (c = c.map((i) => i)), N(e, ["embeddings"], c));
  }
  const s = Z(x, ["metadata"]);
  return (s != null && N(e, ["metadata"], s), e);
}
function Vye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["predictions[]", "embeddings"]);
  if (a != null) {
    let c = a;
    (Array.isArray(c) && (c = c.map((i) => sye(i))), N(e, ["embeddings"], c));
  }
  const s = Z(x, ["metadata"]);
  if (
    (s != null && N(e, ["metadata"], s),
    t && Z(t, ["embeddingApiType"]) === "EMBED_CONTENT")
  ) {
    const c = Z(x, ["embedding"]),
      i = Z(x, ["usageMetadata"]),
      r = Z(x, ["truncated"]);
    if (c) {
      const d = {};
      (i && i.promptTokenCount && (d.tokenCount = i.promptTokenCount),
        r && (d.truncated = r),
        (c.statistics = d),
        N(e, ["embeddings"], [c]));
    }
  }
  return e;
}
function Rye(x, t) {
  const e = {},
    n = Z(x, ["endpoint"]);
  n != null && N(e, ["name"], n);
  const a = Z(x, ["deployedModelId"]);
  return (a != null && N(e, ["deployedModelId"], a), e);
}
function vye(x, t) {
  const e = {};
  if (Z(x, ["displayName"]) !== void 0)
    throw new Error("displayName parameter is not supported in Gemini API.");
  const n = Z(x, ["fileUri"]);
  n != null && N(e, ["fileUri"], n);
  const a = Z(x, ["mimeType"]);
  return (a != null && N(e, ["mimeType"], a), e);
}
function Xye(x, t) {
  const e = {},
    n = Z(x, ["id"]);
  n != null && N(e, ["id"], n);
  const a = Z(x, ["args"]);
  a != null && N(e, ["args"], a);
  const s = Z(x, ["name"]);
  if ((s != null && N(e, ["name"], s), Z(x, ["partialArgs"]) !== void 0))
    throw new Error("partialArgs parameter is not supported in Gemini API.");
  if (Z(x, ["willContinue"]) !== void 0)
    throw new Error("willContinue parameter is not supported in Gemini API.");
  return e;
}
function Fye(x, t) {
  const e = {},
    n = Z(x, ["allowedFunctionNames"]);
  n != null && N(e, ["allowedFunctionNames"], n);
  const a = Z(x, ["mode"]);
  if (
    (a != null && N(e, ["mode"], a),
    Z(x, ["streamFunctionCallArguments"]) !== void 0)
  )
    throw new Error(
      "streamFunctionCallArguments parameter is not supported in Gemini API.",
    );
  return e;
}
function Eye(x, t) {
  const e = {},
    n = Z(x, ["description"]);
  n != null && N(e, ["description"], n);
  const a = Z(x, ["name"]);
  a != null && N(e, ["name"], a);
  const s = Z(x, ["parameters"]);
  s != null && N(e, ["parameters"], s);
  const c = Z(x, ["parametersJsonSchema"]);
  c != null && N(e, ["parametersJsonSchema"], c);
  const i = Z(x, ["response"]);
  i != null && N(e, ["response"], i);
  const r = Z(x, ["responseJsonSchema"]);
  if (
    (r != null && N(e, ["responseJsonSchema"], r),
    Z(x, ["behavior"]) !== void 0)
  )
    throw new Error("behavior parameter is not supported in Vertex AI.");
  return e;
}
function Yye(x, t, e, n) {
  const a = {},
    s = Z(t, ["systemInstruction"]);
  e !== void 0 && s != null && N(e, ["systemInstruction"], oZ(Vs(s)));
  const c = Z(t, ["temperature"]);
  c != null && N(a, ["temperature"], c);
  const i = Z(t, ["topP"]);
  i != null && N(a, ["topP"], i);
  const r = Z(t, ["topK"]);
  r != null && N(a, ["topK"], r);
  const d = Z(t, ["candidateCount"]);
  d != null && N(a, ["candidateCount"], d);
  const h = Z(t, ["maxOutputTokens"]);
  h != null && N(a, ["maxOutputTokens"], h);
  const b = Z(t, ["stopSequences"]);
  b != null && N(a, ["stopSequences"], b);
  const I = Z(t, ["responseLogprobs"]);
  I != null && N(a, ["responseLogprobs"], I);
  const G = Z(t, ["logprobs"]);
  G != null && N(a, ["logprobs"], G);
  const f = Z(t, ["presencePenalty"]);
  f != null && N(a, ["presencePenalty"], f);
  const W = Z(t, ["frequencyPenalty"]);
  W != null && N(a, ["frequencyPenalty"], W);
  const V = Z(t, ["seed"]);
  V != null && N(a, ["seed"], V);
  const v = Z(t, ["responseMimeType"]);
  v != null && N(a, ["responseMimeType"], v);
  const F = Z(t, ["responseSchema"]);
  F != null && N(a, ["responseSchema"], S8(F));
  const y = Z(t, ["responseJsonSchema"]);
  if (
    (y != null && N(a, ["responseJsonSchema"], y),
    Z(t, ["routingConfig"]) !== void 0)
  )
    throw new Error("routingConfig parameter is not supported in Gemini API.");
  if (Z(t, ["modelSelectionConfig"]) !== void 0)
    throw new Error(
      "modelSelectionConfig parameter is not supported in Gemini API.",
    );
  const X = Z(t, ["safetySettings"]);
  if (e !== void 0 && X != null) {
    let L = X;
    (Array.isArray(L) && (L = L.map((J) => w5e(J))),
      N(e, ["safetySettings"], L));
  }
  const w = Z(t, ["tools"]);
  if (e !== void 0 && w != null) {
    let L = Tm(w);
    (Array.isArray(L) && (L = L.map((J) => A5e(Um(J)))), N(e, ["tools"], L));
  }
  const R = Z(t, ["toolConfig"]);
  if (
    (e !== void 0 && R != null && N(e, ["toolConfig"], Y5e(R)),
    Z(t, ["labels"]) !== void 0)
  )
    throw new Error("labels parameter is not supported in Gemini API.");
  const E = Z(t, ["cachedContent"]);
  e !== void 0 && E != null && N(e, ["cachedContent"], jr(x, E));
  const Y = Z(t, ["responseModalities"]);
  Y != null && N(a, ["responseModalities"], Y);
  const H = Z(t, ["mediaResolution"]);
  H != null && N(a, ["mediaResolution"], H);
  const Q = Z(t, ["speechConfig"]);
  if (
    (Q != null && N(a, ["speechConfig"], U8(Q)),
    Z(t, ["audioTimestamp"]) !== void 0)
  )
    throw new Error("audioTimestamp parameter is not supported in Gemini API.");
  const _ = Z(t, ["thinkingConfig"]);
  _ != null && N(a, ["thinkingConfig"], _);
  const M = Z(t, ["imageConfig"]);
  M != null && N(a, ["imageConfig"], s5e(M));
  const j = Z(t, ["enableEnhancedCivicAnswers"]);
  if (
    (j != null && N(a, ["enableEnhancedCivicAnswers"], j),
    Z(t, ["modelArmorConfig"]) !== void 0)
  )
    throw new Error(
      "modelArmorConfig parameter is not supported in Gemini API.",
    );
  const B = Z(t, ["serviceTier"]);
  return (e !== void 0 && B != null && N(e, ["serviceTier"], B), a);
}
function kye(x, t, e, n) {
  const a = {},
    s = Z(t, ["systemInstruction"]);
  e !== void 0 && s != null && N(e, ["systemInstruction"], jm(Vs(s)));
  const c = Z(t, ["temperature"]);
  c != null && N(a, ["temperature"], c);
  const i = Z(t, ["topP"]);
  i != null && N(a, ["topP"], i);
  const r = Z(t, ["topK"]);
  r != null && N(a, ["topK"], r);
  const d = Z(t, ["candidateCount"]);
  d != null && N(a, ["candidateCount"], d);
  const h = Z(t, ["maxOutputTokens"]);
  h != null && N(a, ["maxOutputTokens"], h);
  const b = Z(t, ["stopSequences"]);
  b != null && N(a, ["stopSequences"], b);
  const I = Z(t, ["responseLogprobs"]);
  I != null && N(a, ["responseLogprobs"], I);
  const G = Z(t, ["logprobs"]);
  G != null && N(a, ["logprobs"], G);
  const f = Z(t, ["presencePenalty"]);
  f != null && N(a, ["presencePenalty"], f);
  const W = Z(t, ["frequencyPenalty"]);
  W != null && N(a, ["frequencyPenalty"], W);
  const V = Z(t, ["seed"]);
  V != null && N(a, ["seed"], V);
  const v = Z(t, ["responseMimeType"]);
  v != null && N(a, ["responseMimeType"], v);
  const F = Z(t, ["responseSchema"]);
  F != null && N(a, ["responseSchema"], S8(F));
  const y = Z(t, ["responseJsonSchema"]);
  y != null && N(a, ["responseJsonSchema"], y);
  const X = Z(t, ["routingConfig"]);
  X != null && N(a, ["routingConfig"], X);
  const w = Z(t, ["modelSelectionConfig"]);
  w != null && N(a, ["modelConfig"], w);
  const R = Z(t, ["safetySettings"]);
  if (e !== void 0 && R != null) {
    let te = R;
    (Array.isArray(te) && (te = te.map((q) => q)),
      N(e, ["safetySettings"], te));
  }
  const E = Z(t, ["tools"]);
  if (e !== void 0 && E != null) {
    let te = Tm(E);
    (Array.isArray(te) && (te = te.map((q) => tne(Um(q)))),
      N(e, ["tools"], te));
  }
  const Y = Z(t, ["toolConfig"]);
  e !== void 0 && Y != null && N(e, ["toolConfig"], k5e(Y));
  const H = Z(t, ["labels"]);
  e !== void 0 && H != null && N(e, ["labels"], H);
  const Q = Z(t, ["cachedContent"]);
  e !== void 0 && Q != null && N(e, ["cachedContent"], jr(x, Q));
  const _ = Z(t, ["responseModalities"]);
  _ != null && N(a, ["responseModalities"], _);
  const M = Z(t, ["mediaResolution"]);
  M != null && N(a, ["mediaResolution"], M);
  const j = Z(t, ["speechConfig"]);
  j != null && N(a, ["speechConfig"], ene(U8(j)));
  const B = Z(t, ["audioTimestamp"]);
  B != null && N(a, ["audioTimestamp"], B);
  const L = Z(t, ["thinkingConfig"]);
  L != null && N(a, ["thinkingConfig"], L);
  const J = Z(t, ["imageConfig"]);
  if (
    (J != null && N(a, ["imageConfig"], l5e(J)),
    Z(t, ["enableEnhancedCivicAnswers"]) !== void 0)
  )
    throw new Error(
      "enableEnhancedCivicAnswers parameter is not supported in Vertex AI.",
    );
  const S = Z(t, ["modelArmorConfig"]);
  e !== void 0 && S != null && N(e, ["modelArmorConfig"], S);
  const P = Z(t, ["serviceTier"]);
  return (e !== void 0 && P != null && N(e, ["serviceTier"], P), a);
}
function hz(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["contents"]);
  if (s != null) {
    let i = F2(s);
    (Array.isArray(i) && (i = i.map((r) => oZ(r))), N(n, ["contents"], i));
  }
  const c = Z(t, ["config"]);
  return (c != null && N(n, ["generationConfig"], Yye(x, c, n)), n);
}
function Iz(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["contents"]);
  if (s != null) {
    let i = F2(s);
    (Array.isArray(i) && (i = i.map((r) => jm(r))), N(n, ["contents"], i));
  }
  const c = Z(t, ["config"]);
  return (c != null && N(n, ["generationConfig"], kye(x, c, n)), n);
}
function bz(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["candidates"]);
  if (a != null) {
    let h = a;
    (Array.isArray(h) && (h = h.map((b) => tye(b))), N(e, ["candidates"], h));
  }
  const s = Z(x, ["modelVersion"]);
  s != null && N(e, ["modelVersion"], s);
  const c = Z(x, ["promptFeedback"]);
  c != null && N(e, ["promptFeedback"], c);
  const i = Z(x, ["responseId"]);
  i != null && N(e, ["responseId"], i);
  const r = Z(x, ["usageMetadata"]);
  r != null && N(e, ["usageMetadata"], r);
  const d = Z(x, ["modelStatus"]);
  return (d != null && N(e, ["modelStatus"], d), e);
}
function mz(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["candidates"]);
  if (a != null) {
    let h = a;
    (Array.isArray(h) && (h = h.map((b) => b)), N(e, ["candidates"], h));
  }
  const s = Z(x, ["createTime"]);
  s != null && N(e, ["createTime"], s);
  const c = Z(x, ["modelVersion"]);
  c != null && N(e, ["modelVersion"], c);
  const i = Z(x, ["promptFeedback"]);
  i != null && N(e, ["promptFeedback"], i);
  const r = Z(x, ["responseId"]);
  r != null && N(e, ["responseId"], r);
  const d = Z(x, ["usageMetadata"]);
  return (d != null && N(e, ["usageMetadata"], d), e);
}
function Aye(x, t, e) {
  const n = {};
  if (Z(x, ["outputGcsUri"]) !== void 0)
    throw new Error("outputGcsUri parameter is not supported in Gemini API.");
  if (Z(x, ["negativePrompt"]) !== void 0)
    throw new Error("negativePrompt parameter is not supported in Gemini API.");
  const a = Z(x, ["numberOfImages"]);
  t !== void 0 && a != null && N(t, ["parameters", "sampleCount"], a);
  const s = Z(x, ["aspectRatio"]);
  t !== void 0 && s != null && N(t, ["parameters", "aspectRatio"], s);
  const c = Z(x, ["guidanceScale"]);
  if (
    (t !== void 0 && c != null && N(t, ["parameters", "guidanceScale"], c),
    Z(x, ["seed"]) !== void 0)
  )
    throw new Error("seed parameter is not supported in Gemini API.");
  const i = Z(x, ["safetyFilterLevel"]);
  t !== void 0 && i != null && N(t, ["parameters", "safetySetting"], i);
  const r = Z(x, ["personGeneration"]);
  t !== void 0 && r != null && N(t, ["parameters", "personGeneration"], r);
  const d = Z(x, ["includeSafetyAttributes"]);
  t !== void 0 &&
    d != null &&
    N(t, ["parameters", "includeSafetyAttributes"], d);
  const h = Z(x, ["includeRaiReason"]);
  t !== void 0 && h != null && N(t, ["parameters", "includeRaiReason"], h);
  const b = Z(x, ["language"]);
  t !== void 0 && b != null && N(t, ["parameters", "language"], b);
  const I = Z(x, ["outputMimeType"]);
  t !== void 0 &&
    I != null &&
    N(t, ["parameters", "outputOptions", "mimeType"], I);
  const G = Z(x, ["outputCompressionQuality"]);
  if (
    (t !== void 0 &&
      G != null &&
      N(t, ["parameters", "outputOptions", "compressionQuality"], G),
    Z(x, ["addWatermark"]) !== void 0)
  )
    throw new Error("addWatermark parameter is not supported in Gemini API.");
  if (Z(x, ["labels"]) !== void 0)
    throw new Error("labels parameter is not supported in Gemini API.");
  const f = Z(x, ["imageSize"]);
  if (
    (t !== void 0 && f != null && N(t, ["parameters", "sampleImageSize"], f),
    Z(x, ["enhancePrompt"]) !== void 0)
  )
    throw new Error("enhancePrompt parameter is not supported in Gemini API.");
  return n;
}
function Hye(x, t, e) {
  const n = {},
    a = Z(x, ["outputGcsUri"]);
  t !== void 0 && a != null && N(t, ["parameters", "storageUri"], a);
  const s = Z(x, ["negativePrompt"]);
  t !== void 0 && s != null && N(t, ["parameters", "negativePrompt"], s);
  const c = Z(x, ["numberOfImages"]);
  t !== void 0 && c != null && N(t, ["parameters", "sampleCount"], c);
  const i = Z(x, ["aspectRatio"]);
  t !== void 0 && i != null && N(t, ["parameters", "aspectRatio"], i);
  const r = Z(x, ["guidanceScale"]);
  t !== void 0 && r != null && N(t, ["parameters", "guidanceScale"], r);
  const d = Z(x, ["seed"]);
  t !== void 0 && d != null && N(t, ["parameters", "seed"], d);
  const h = Z(x, ["safetyFilterLevel"]);
  t !== void 0 && h != null && N(t, ["parameters", "safetySetting"], h);
  const b = Z(x, ["personGeneration"]);
  t !== void 0 && b != null && N(t, ["parameters", "personGeneration"], b);
  const I = Z(x, ["includeSafetyAttributes"]);
  t !== void 0 &&
    I != null &&
    N(t, ["parameters", "includeSafetyAttributes"], I);
  const G = Z(x, ["includeRaiReason"]);
  t !== void 0 && G != null && N(t, ["parameters", "includeRaiReason"], G);
  const f = Z(x, ["language"]);
  t !== void 0 && f != null && N(t, ["parameters", "language"], f);
  const W = Z(x, ["outputMimeType"]);
  t !== void 0 &&
    W != null &&
    N(t, ["parameters", "outputOptions", "mimeType"], W);
  const V = Z(x, ["outputCompressionQuality"]);
  t !== void 0 &&
    V != null &&
    N(t, ["parameters", "outputOptions", "compressionQuality"], V);
  const v = Z(x, ["addWatermark"]);
  t !== void 0 && v != null && N(t, ["parameters", "addWatermark"], v);
  const F = Z(x, ["labels"]);
  t !== void 0 && F != null && N(t, ["labels"], F);
  const y = Z(x, ["imageSize"]);
  t !== void 0 && y != null && N(t, ["parameters", "sampleImageSize"], y);
  const X = Z(x, ["enhancePrompt"]);
  return (
    t !== void 0 && X != null && N(t, ["parameters", "enhancePrompt"], X),
    n
  );
}
function Qye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["prompt"]);
  s != null && N(n, ["instances[0]", "prompt"], s);
  const c = Z(t, ["config"]);
  return (c != null && Aye(c, n), n);
}
function Jye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["prompt"]);
  s != null && N(n, ["instances[0]", "prompt"], s);
  const c = Z(t, ["config"]);
  return (c != null && Hye(c, n), n);
}
function _ye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["predictions"]);
  if (a != null) {
    let c = a;
    (Array.isArray(c) && (c = c.map((i) => Oye(i))),
      N(e, ["generatedImages"], c));
  }
  const s = Z(x, ["positivePromptSafetyAttributes"]);
  return (s != null && N(e, ["positivePromptSafetyAttributes"], qxe(s)), e);
}
function Lye(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["predictions"]);
  if (a != null) {
    let c = a;
    (Array.isArray(c) && (c = c.map((i) => UF(i))),
      N(e, ["generatedImages"], c));
  }
  const s = Z(x, ["positivePromptSafetyAttributes"]);
  return (s != null && N(e, ["positivePromptSafetyAttributes"], $xe(s)), e);
}
function Cye(x, t, e) {
  const n = {},
    a = Z(x, ["numberOfVideos"]);
  if (
    (t !== void 0 && a != null && N(t, ["parameters", "sampleCount"], a),
    Z(x, ["outputGcsUri"]) !== void 0)
  )
    throw new Error("outputGcsUri parameter is not supported in Gemini API.");
  if (Z(x, ["fps"]) !== void 0)
    throw new Error("fps parameter is not supported in Gemini API.");
  const s = Z(x, ["durationSeconds"]);
  if (
    (t !== void 0 && s != null && N(t, ["parameters", "durationSeconds"], s),
    Z(x, ["seed"]) !== void 0)
  )
    throw new Error("seed parameter is not supported in Gemini API.");
  const c = Z(x, ["aspectRatio"]);
  t !== void 0 && c != null && N(t, ["parameters", "aspectRatio"], c);
  const i = Z(x, ["resolution"]);
  t !== void 0 && i != null && N(t, ["parameters", "resolution"], i);
  const r = Z(x, ["personGeneration"]);
  if (
    (t !== void 0 && r != null && N(t, ["parameters", "personGeneration"], r),
    Z(x, ["pubsubTopic"]) !== void 0)
  )
    throw new Error("pubsubTopic parameter is not supported in Gemini API.");
  const d = Z(x, ["negativePrompt"]);
  t !== void 0 && d != null && N(t, ["parameters", "negativePrompt"], d);
  const h = Z(x, ["enhancePrompt"]);
  if (
    (t !== void 0 && h != null && N(t, ["parameters", "enhancePrompt"], h),
    Z(x, ["generateAudio"]) !== void 0)
  )
    throw new Error("generateAudio parameter is not supported in Gemini API.");
  const b = Z(x, ["lastFrame"]);
  t !== void 0 && b != null && N(t, ["instances[0]", "lastFrame"], TF(b));
  const I = Z(x, ["referenceImages"]);
  if (t !== void 0 && I != null) {
    let G = I;
    (Array.isArray(G) && (G = G.map((f) => z5e(f))),
      N(t, ["instances[0]", "referenceImages"], G));
  }
  if (Z(x, ["mask"]) !== void 0)
    throw new Error("mask parameter is not supported in Gemini API.");
  if (Z(x, ["compressionQuality"]) !== void 0)
    throw new Error(
      "compressionQuality parameter is not supported in Gemini API.",
    );
  if (Z(x, ["labels"]) !== void 0)
    throw new Error("labels parameter is not supported in Gemini API.");
  return n;
}
function Sye(x, t, e) {
  const n = {},
    a = Z(x, ["numberOfVideos"]);
  t !== void 0 && a != null && N(t, ["parameters", "sampleCount"], a);
  const s = Z(x, ["outputGcsUri"]);
  t !== void 0 && s != null && N(t, ["parameters", "storageUri"], s);
  const c = Z(x, ["fps"]);
  t !== void 0 && c != null && N(t, ["parameters", "fps"], c);
  const i = Z(x, ["durationSeconds"]);
  t !== void 0 && i != null && N(t, ["parameters", "durationSeconds"], i);
  const r = Z(x, ["seed"]);
  t !== void 0 && r != null && N(t, ["parameters", "seed"], r);
  const d = Z(x, ["aspectRatio"]);
  t !== void 0 && d != null && N(t, ["parameters", "aspectRatio"], d);
  const h = Z(x, ["resolution"]);
  t !== void 0 && h != null && N(t, ["parameters", "resolution"], h);
  const b = Z(x, ["personGeneration"]);
  t !== void 0 && b != null && N(t, ["parameters", "personGeneration"], b);
  const I = Z(x, ["pubsubTopic"]);
  t !== void 0 && I != null && N(t, ["parameters", "pubsubTopic"], I);
  const G = Z(x, ["negativePrompt"]);
  t !== void 0 && G != null && N(t, ["parameters", "negativePrompt"], G);
  const f = Z(x, ["enhancePrompt"]);
  t !== void 0 && f != null && N(t, ["parameters", "enhancePrompt"], f);
  const W = Z(x, ["generateAudio"]);
  t !== void 0 && W != null && N(t, ["parameters", "generateAudio"], W);
  const V = Z(x, ["lastFrame"]);
  t !== void 0 && V != null && N(t, ["instances[0]", "lastFrame"], mi(V));
  const v = Z(x, ["referenceImages"]);
  if (t !== void 0 && v != null) {
    let w = v;
    (Array.isArray(w) && (w = w.map((R) => K5e(R))),
      N(t, ["instances[0]", "referenceImages"], w));
  }
  const F = Z(x, ["mask"]);
  t !== void 0 && F != null && N(t, ["instances[0]", "mask"], B5e(F));
  const y = Z(x, ["compressionQuality"]);
  t !== void 0 && y != null && N(t, ["parameters", "compressionQuality"], y);
  const X = Z(x, ["labels"]);
  return (t !== void 0 && X != null && N(t, ["labels"], X), n);
}
function Uye(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  n != null && N(e, ["name"], n);
  const a = Z(x, ["metadata"]);
  a != null && N(e, ["metadata"], a);
  const s = Z(x, ["done"]);
  s != null && N(e, ["done"], s);
  const c = Z(x, ["error"]);
  c != null && N(e, ["error"], c);
  const i = Z(x, ["response", "generateVideoResponse"]);
  return (i != null && N(e, ["response"], Bye(i)), e);
}
function Tye(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  n != null && N(e, ["name"], n);
  const a = Z(x, ["metadata"]);
  a != null && N(e, ["metadata"], a);
  const s = Z(x, ["done"]);
  s != null && N(e, ["done"], s);
  const c = Z(x, ["error"]);
  c != null && N(e, ["error"], c);
  const i = Z(x, ["response"]);
  return (i != null && N(e, ["response"], zye(i)), e);
}
function Mye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["prompt"]);
  s != null && N(n, ["instances[0]", "prompt"], s);
  const c = Z(t, ["image"]);
  c != null && N(n, ["instances[0]", "image"], TF(c));
  const i = Z(t, ["video"]);
  i != null && N(n, ["instances[0]", "video"], xne(i));
  const r = Z(t, ["source"]);
  r != null && Kye(r, n);
  const d = Z(t, ["config"]);
  return (d != null && Cye(d, n), n);
}
function jye(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["prompt"]);
  s != null && N(n, ["instances[0]", "prompt"], s);
  const c = Z(t, ["image"]);
  c != null && N(n, ["instances[0]", "image"], mi(c));
  const i = Z(t, ["video"]);
  i != null && N(n, ["instances[0]", "video"], nne(i));
  const r = Z(t, ["source"]);
  r != null && Pye(r, n);
  const d = Z(t, ["config"]);
  return (d != null && Sye(d, n), n);
}
function Bye(x, t) {
  const e = {},
    n = Z(x, ["generatedSamples"]);
  if (n != null) {
    let c = n;
    (Array.isArray(c) && (c = c.map((i) => qye(i))),
      N(e, ["generatedVideos"], c));
  }
  const a = Z(x, ["raiMediaFilteredCount"]);
  a != null && N(e, ["raiMediaFilteredCount"], a);
  const s = Z(x, ["raiMediaFilteredReasons"]);
  return (s != null && N(e, ["raiMediaFilteredReasons"], s), e);
}
function zye(x, t) {
  const e = {},
    n = Z(x, ["videos"]);
  if (n != null) {
    let c = n;
    (Array.isArray(c) && (c = c.map((i) => $ye(i))),
      N(e, ["generatedVideos"], c));
  }
  const a = Z(x, ["raiMediaFilteredCount"]);
  a != null && N(e, ["raiMediaFilteredCount"], a);
  const s = Z(x, ["raiMediaFilteredReasons"]);
  return (s != null && N(e, ["raiMediaFilteredReasons"], s), e);
}
function Kye(x, t, e) {
  const n = {},
    a = Z(x, ["prompt"]);
  t !== void 0 && a != null && N(t, ["instances[0]", "prompt"], a);
  const s = Z(x, ["image"]);
  t !== void 0 && s != null && N(t, ["instances[0]", "image"], TF(s));
  const c = Z(x, ["video"]);
  return (
    t !== void 0 && c != null && N(t, ["instances[0]", "video"], xne(c)),
    n
  );
}
function Pye(x, t, e) {
  const n = {},
    a = Z(x, ["prompt"]);
  t !== void 0 && a != null && N(t, ["instances[0]", "prompt"], a);
  const s = Z(x, ["image"]);
  t !== void 0 && s != null && N(t, ["instances[0]", "image"], mi(s));
  const c = Z(x, ["video"]);
  return (
    t !== void 0 && c != null && N(t, ["instances[0]", "video"], nne(c)),
    n
  );
}
function Oye(x, t) {
  const e = {},
    n = Z(x, ["_self"]);
  n != null && N(e, ["image"], c5e(n));
  const a = Z(x, ["raiFilteredReason"]);
  a != null && N(e, ["raiFilteredReason"], a);
  const s = Z(x, ["_self"]);
  return (s != null && N(e, ["safetyAttributes"], qxe(s)), e);
}
function UF(x, t) {
  const e = {},
    n = Z(x, ["_self"]);
  n != null && N(e, ["image"], Dxe(n));
  const a = Z(x, ["raiFilteredReason"]);
  a != null && N(e, ["raiFilteredReason"], a);
  const s = Z(x, ["_self"]);
  s != null && N(e, ["safetyAttributes"], $xe(s));
  const c = Z(x, ["prompt"]);
  return (c != null && N(e, ["enhancedPrompt"], c), e);
}
function Dye(x, t) {
  const e = {},
    n = Z(x, ["_self"]);
  n != null && N(e, ["mask"], Dxe(n));
  const a = Z(x, ["labels"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)), N(e, ["labels"], s));
  }
  return e;
}
function qye(x, t) {
  const e = {},
    n = Z(x, ["video"]);
  return (n != null && N(e, ["video"], M5e(n)), e);
}
function $ye(x, t) {
  const e = {},
    n = Z(x, ["_self"]);
  return (n != null && N(e, ["video"], j5e(n)), e);
}
function e5e(x, t) {
  const e = {},
    n = Z(x, ["modelSelectionConfig"]);
  n != null && N(e, ["modelConfig"], n);
  const a = Z(x, ["responseJsonSchema"]);
  a != null && N(e, ["responseJsonSchema"], a);
  const s = Z(x, ["audioTimestamp"]);
  s != null && N(e, ["audioTimestamp"], s);
  const c = Z(x, ["candidateCount"]);
  c != null && N(e, ["candidateCount"], c);
  const i = Z(x, ["enableAffectiveDialog"]);
  i != null && N(e, ["enableAffectiveDialog"], i);
  const r = Z(x, ["frequencyPenalty"]);
  r != null && N(e, ["frequencyPenalty"], r);
  const d = Z(x, ["logprobs"]);
  d != null && N(e, ["logprobs"], d);
  const h = Z(x, ["maxOutputTokens"]);
  h != null && N(e, ["maxOutputTokens"], h);
  const b = Z(x, ["mediaResolution"]);
  b != null && N(e, ["mediaResolution"], b);
  const I = Z(x, ["presencePenalty"]);
  I != null && N(e, ["presencePenalty"], I);
  const G = Z(x, ["responseLogprobs"]);
  G != null && N(e, ["responseLogprobs"], G);
  const f = Z(x, ["responseMimeType"]);
  f != null && N(e, ["responseMimeType"], f);
  const W = Z(x, ["responseModalities"]);
  W != null && N(e, ["responseModalities"], W);
  const V = Z(x, ["responseSchema"]);
  V != null && N(e, ["responseSchema"], V);
  const v = Z(x, ["routingConfig"]);
  v != null && N(e, ["routingConfig"], v);
  const F = Z(x, ["seed"]);
  F != null && N(e, ["seed"], F);
  const y = Z(x, ["speechConfig"]);
  y != null && N(e, ["speechConfig"], ene(y));
  const X = Z(x, ["stopSequences"]);
  X != null && N(e, ["stopSequences"], X);
  const w = Z(x, ["temperature"]);
  w != null && N(e, ["temperature"], w);
  const R = Z(x, ["thinkingConfig"]);
  R != null && N(e, ["thinkingConfig"], R);
  const E = Z(x, ["topK"]);
  E != null && N(e, ["topK"], E);
  const Y = Z(x, ["topP"]);
  if (
    (Y != null && N(e, ["topP"], Y),
    Z(x, ["enableEnhancedCivicAnswers"]) !== void 0)
  )
    throw new Error(
      "enableEnhancedCivicAnswers parameter is not supported in Vertex AI.",
    );
  return e;
}
function t5e(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  return (a != null && N(n, ["_url", "name"], tn(x, a)), n);
}
function x5e(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  return (a != null && N(n, ["_url", "name"], tn(x, a)), n);
}
function n5e(x, t) {
  const e = {},
    n = Z(x, ["authConfig"]);
  n != null && N(e, ["authConfig"], $Ze(n));
  const a = Z(x, ["enableWidget"]);
  return (a != null && N(e, ["enableWidget"], a), e);
}
function a5e(x, t) {
  const e = {},
    n = Z(x, ["searchTypes"]);
  if (
    (n != null && N(e, ["searchTypes"], n),
    Z(x, ["blockingConfidence"]) !== void 0)
  )
    throw new Error(
      "blockingConfidence parameter is not supported in Gemini API.",
    );
  if (Z(x, ["excludeDomains"]) !== void 0)
    throw new Error("excludeDomains parameter is not supported in Gemini API.");
  const a = Z(x, ["timeRangeFilter"]);
  return (a != null && N(e, ["timeRangeFilter"], a), e);
}
function s5e(x, t) {
  const e = {},
    n = Z(x, ["aspectRatio"]);
  n != null && N(e, ["aspectRatio"], n);
  const a = Z(x, ["imageSize"]);
  if (
    (a != null && N(e, ["imageSize"], a), Z(x, ["personGeneration"]) !== void 0)
  )
    throw new Error(
      "personGeneration parameter is not supported in Gemini API.",
    );
  if (Z(x, ["prominentPeople"]) !== void 0)
    throw new Error(
      "prominentPeople parameter is not supported in Gemini API.",
    );
  if (Z(x, ["outputMimeType"]) !== void 0)
    throw new Error("outputMimeType parameter is not supported in Gemini API.");
  if (Z(x, ["outputCompressionQuality"]) !== void 0)
    throw new Error(
      "outputCompressionQuality parameter is not supported in Gemini API.",
    );
  if (Z(x, ["imageOutputOptions"]) !== void 0)
    throw new Error(
      "imageOutputOptions parameter is not supported in Gemini API.",
    );
  return e;
}
function l5e(x, t) {
  const e = {},
    n = Z(x, ["aspectRatio"]);
  n != null && N(e, ["aspectRatio"], n);
  const a = Z(x, ["imageSize"]);
  a != null && N(e, ["imageSize"], a);
  const s = Z(x, ["personGeneration"]);
  s != null && N(e, ["personGeneration"], s);
  const c = Z(x, ["prominentPeople"]);
  c != null && N(e, ["prominentPeople"], c);
  const i = Z(x, ["outputMimeType"]);
  i != null && N(e, ["imageOutputOptions", "mimeType"], i);
  const r = Z(x, ["outputCompressionQuality"]);
  r != null && N(e, ["imageOutputOptions", "compressionQuality"], r);
  const d = Z(x, ["imageOutputOptions"]);
  return (d != null && N(e, ["imageOutputOptions"], d), e);
}
function c5e(x, t) {
  const e = {},
    n = Z(x, ["bytesBase64Encoded"]);
  n != null && N(e, ["imageBytes"], H1(n));
  const a = Z(x, ["mimeType"]);
  return (a != null && N(e, ["mimeType"], a), e);
}
function Dxe(x, t) {
  const e = {},
    n = Z(x, ["gcsUri"]);
  n != null && N(e, ["gcsUri"], n);
  const a = Z(x, ["bytesBase64Encoded"]);
  a != null && N(e, ["imageBytes"], H1(a));
  const s = Z(x, ["mimeType"]);
  return (s != null && N(e, ["mimeType"], s), e);
}
function TF(x, t) {
  const e = {};
  if (Z(x, ["gcsUri"]) !== void 0)
    throw new Error("gcsUri parameter is not supported in Gemini API.");
  const n = Z(x, ["imageBytes"]);
  n != null && N(e, ["bytesBase64Encoded"], H1(n));
  const a = Z(x, ["mimeType"]);
  return (a != null && N(e, ["mimeType"], a), e);
}
function mi(x, t) {
  const e = {},
    n = Z(x, ["gcsUri"]);
  n != null && N(e, ["gcsUri"], n);
  const a = Z(x, ["imageBytes"]);
  a != null && N(e, ["bytesBase64Encoded"], H1(a));
  const s = Z(x, ["mimeType"]);
  return (s != null && N(e, ["mimeType"], s), e);
}
function i5e(x, t, e, n) {
  const a = {},
    s = Z(t, ["pageSize"]);
  e !== void 0 && s != null && N(e, ["_query", "pageSize"], s);
  const c = Z(t, ["pageToken"]);
  e !== void 0 && c != null && N(e, ["_query", "pageToken"], c);
  const i = Z(t, ["filter"]);
  e !== void 0 && i != null && N(e, ["_query", "filter"], i);
  const r = Z(t, ["queryBase"]);
  return (
    e !== void 0 && r != null && N(e, ["_url", "models_url"], Uxe(x, r)),
    a
  );
}
function o5e(x, t, e, n) {
  const a = {},
    s = Z(t, ["pageSize"]);
  e !== void 0 && s != null && N(e, ["_query", "pageSize"], s);
  const c = Z(t, ["pageToken"]);
  e !== void 0 && c != null && N(e, ["_query", "pageToken"], c);
  const i = Z(t, ["filter"]);
  e !== void 0 && i != null && N(e, ["_query", "filter"], i);
  const r = Z(t, ["queryBase"]);
  return (
    e !== void 0 && r != null && N(e, ["_url", "models_url"], Uxe(x, r)),
    a
  );
}
function r5e(x, t, e) {
  const n = {},
    a = Z(t, ["config"]);
  return (a != null && i5e(x, a, n), n);
}
function d5e(x, t, e) {
  const n = {},
    a = Z(t, ["config"]);
  return (a != null && o5e(x, a, n), n);
}
function u5e(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["nextPageToken"]);
  a != null && N(e, ["nextPageToken"], a);
  const s = Z(x, ["_self"]);
  if (s != null) {
    let c = Txe(s);
    (Array.isArray(c) && (c = c.map((i) => MQ(i))), N(e, ["models"], c));
  }
  return e;
}
function h5e(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["nextPageToken"]);
  a != null && N(e, ["nextPageToken"], a);
  const s = Z(x, ["_self"]);
  if (s != null) {
    let c = Txe(s);
    (Array.isArray(c) && (c = c.map((i) => jQ(i))), N(e, ["models"], c));
  }
  return e;
}
function I5e(x, t) {
  const e = {},
    n = Z(x, ["maskMode"]);
  n != null && N(e, ["maskMode"], n);
  const a = Z(x, ["segmentationClasses"]);
  a != null && N(e, ["maskClasses"], a);
  const s = Z(x, ["maskDilation"]);
  return (s != null && N(e, ["dilation"], s), e);
}
function MQ(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  n != null && N(e, ["name"], n);
  const a = Z(x, ["displayName"]);
  a != null && N(e, ["displayName"], a);
  const s = Z(x, ["description"]);
  s != null && N(e, ["description"], s);
  const c = Z(x, ["version"]);
  c != null && N(e, ["version"], c);
  const i = Z(x, ["_self"]);
  i != null && N(e, ["tunedModelInfo"], H5e(i));
  const r = Z(x, ["inputTokenLimit"]);
  r != null && N(e, ["inputTokenLimit"], r);
  const d = Z(x, ["outputTokenLimit"]);
  d != null && N(e, ["outputTokenLimit"], d);
  const h = Z(x, ["supportedGenerationMethods"]);
  h != null && N(e, ["supportedActions"], h);
  const b = Z(x, ["temperature"]);
  b != null && N(e, ["temperature"], b);
  const I = Z(x, ["maxTemperature"]);
  I != null && N(e, ["maxTemperature"], I);
  const G = Z(x, ["topP"]);
  G != null && N(e, ["topP"], G);
  const f = Z(x, ["topK"]);
  f != null && N(e, ["topK"], f);
  const W = Z(x, ["thinking"]);
  return (W != null && N(e, ["thinking"], W), e);
}
function jQ(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  n != null && N(e, ["name"], n);
  const a = Z(x, ["displayName"]);
  a != null && N(e, ["displayName"], a);
  const s = Z(x, ["description"]);
  s != null && N(e, ["description"], s);
  const c = Z(x, ["versionId"]);
  c != null && N(e, ["version"], c);
  const i = Z(x, ["deployedModels"]);
  if (i != null) {
    let I = i;
    (Array.isArray(I) && (I = I.map((G) => Rye(G))), N(e, ["endpoints"], I));
  }
  const r = Z(x, ["labels"]);
  r != null && N(e, ["labels"], r);
  const d = Z(x, ["_self"]);
  d != null && N(e, ["tunedModelInfo"], Q5e(d));
  const h = Z(x, ["defaultCheckpointId"]);
  h != null && N(e, ["defaultCheckpointId"], h);
  const b = Z(x, ["checkpoints"]);
  if (b != null) {
    let I = b;
    (Array.isArray(I) && (I = I.map((G) => G)), N(e, ["checkpoints"], I));
  }
  return e;
}
function b5e(x, t) {
  const e = {},
    n = Z(x, ["speakerVoiceConfigs"]);
  if (n != null) {
    let a = n;
    (Array.isArray(a) && (a = a.map((s) => E5e(s))),
      N(e, ["speakerVoiceConfigs"], a));
  }
  return e;
}
function m5e(x, t) {
  const e = {},
    n = Z(x, ["mediaResolution"]);
  n != null && N(e, ["mediaResolution"], n);
  const a = Z(x, ["codeExecutionResult"]);
  a != null && N(e, ["codeExecutionResult"], a);
  const s = Z(x, ["executableCode"]);
  s != null && N(e, ["executableCode"], s);
  const c = Z(x, ["fileData"]);
  c != null && N(e, ["fileData"], vye(c));
  const i = Z(x, ["functionCall"]);
  i != null && N(e, ["functionCall"], Xye(i));
  const r = Z(x, ["functionResponse"]);
  r != null && N(e, ["functionResponse"], r);
  const d = Z(x, ["inlineData"]);
  d != null && N(e, ["inlineData"], eye(d));
  const h = Z(x, ["text"]);
  h != null && N(e, ["text"], h);
  const b = Z(x, ["thought"]);
  b != null && N(e, ["thought"], b);
  const I = Z(x, ["thoughtSignature"]);
  I != null && N(e, ["thoughtSignature"], I);
  const G = Z(x, ["videoMetadata"]);
  G != null && N(e, ["videoMetadata"], G);
  const f = Z(x, ["toolCall"]);
  f != null && N(e, ["toolCall"], f);
  const W = Z(x, ["toolResponse"]);
  W != null && N(e, ["toolResponse"], W);
  const V = Z(x, ["partMetadata"]);
  return (V != null && N(e, ["partMetadata"], V), e);
}
function p5e(x, t) {
  const e = {},
    n = Z(x, ["mediaResolution"]);
  n != null && N(e, ["mediaResolution"], n);
  const a = Z(x, ["codeExecutionResult"]);
  a != null && N(e, ["codeExecutionResult"], a);
  const s = Z(x, ["executableCode"]);
  s != null && N(e, ["executableCode"], s);
  const c = Z(x, ["fileData"]);
  c != null && N(e, ["fileData"], c);
  const i = Z(x, ["functionCall"]);
  i != null && N(e, ["functionCall"], i);
  const r = Z(x, ["functionResponse"]);
  r != null && N(e, ["functionResponse"], r);
  const d = Z(x, ["inlineData"]);
  d != null && N(e, ["inlineData"], d);
  const h = Z(x, ["text"]);
  h != null && N(e, ["text"], h);
  const b = Z(x, ["thought"]);
  b != null && N(e, ["thought"], b);
  const I = Z(x, ["thoughtSignature"]);
  I != null && N(e, ["thoughtSignature"], I);
  const G = Z(x, ["videoMetadata"]);
  if ((G != null && N(e, ["videoMetadata"], G), Z(x, ["toolCall"]) !== void 0))
    throw new Error("toolCall parameter is not supported in Vertex AI.");
  if (Z(x, ["toolResponse"]) !== void 0)
    throw new Error("toolResponse parameter is not supported in Vertex AI.");
  if (Z(x, ["partMetadata"]) !== void 0)
    throw new Error("partMetadata parameter is not supported in Vertex AI.");
  return e;
}
function f5e(x, t) {
  const e = {},
    n = Z(x, ["productImage"]);
  return (n != null && N(e, ["image"], mi(n)), e);
}
function G5e(x, t, e) {
  const n = {},
    a = Z(x, ["numberOfImages"]);
  t !== void 0 && a != null && N(t, ["parameters", "sampleCount"], a);
  const s = Z(x, ["baseSteps"]);
  t !== void 0 && s != null && N(t, ["parameters", "baseSteps"], s);
  const c = Z(x, ["outputGcsUri"]);
  t !== void 0 && c != null && N(t, ["parameters", "storageUri"], c);
  const i = Z(x, ["seed"]);
  t !== void 0 && i != null && N(t, ["parameters", "seed"], i);
  const r = Z(x, ["safetyFilterLevel"]);
  t !== void 0 && r != null && N(t, ["parameters", "safetySetting"], r);
  const d = Z(x, ["personGeneration"]);
  t !== void 0 && d != null && N(t, ["parameters", "personGeneration"], d);
  const h = Z(x, ["addWatermark"]);
  t !== void 0 && h != null && N(t, ["parameters", "addWatermark"], h);
  const b = Z(x, ["outputMimeType"]);
  t !== void 0 &&
    b != null &&
    N(t, ["parameters", "outputOptions", "mimeType"], b);
  const I = Z(x, ["outputCompressionQuality"]);
  t !== void 0 &&
    I != null &&
    N(t, ["parameters", "outputOptions", "compressionQuality"], I);
  const G = Z(x, ["enhancePrompt"]);
  t !== void 0 && G != null && N(t, ["parameters", "enhancePrompt"], G);
  const f = Z(x, ["labels"]);
  return (t !== void 0 && f != null && N(t, ["labels"], f), n);
}
function g5e(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["source"]);
  s != null && y5e(s, n);
  const c = Z(t, ["config"]);
  return (c != null && G5e(c, n), n);
}
function Z5e(x, t) {
  const e = {},
    n = Z(x, ["predictions"]);
  if (n != null) {
    let a = n;
    (Array.isArray(a) && (a = a.map((s) => UF(s))),
      N(e, ["generatedImages"], a));
  }
  return e;
}
function y5e(x, t, e) {
  const n = {},
    a = Z(x, ["prompt"]);
  t !== void 0 && a != null && N(t, ["instances[0]", "prompt"], a);
  const s = Z(x, ["personImage"]);
  t !== void 0 &&
    s != null &&
    N(t, ["instances[0]", "personImage", "image"], mi(s));
  const c = Z(x, ["productImages"]);
  if (t !== void 0 && c != null) {
    let i = c;
    (Array.isArray(i) && (i = i.map((r) => f5e(r))),
      N(t, ["instances[0]", "productImages"], i));
  }
  return n;
}
function N5e(x, t) {
  const e = {},
    n = Z(x, ["referenceImage"]);
  n != null && N(e, ["referenceImage"], mi(n));
  const a = Z(x, ["referenceId"]);
  a != null && N(e, ["referenceId"], a);
  const s = Z(x, ["referenceType"]);
  s != null && N(e, ["referenceType"], s);
  const c = Z(x, ["maskImageConfig"]);
  c != null && N(e, ["maskImageConfig"], I5e(c));
  const i = Z(x, ["controlImageConfig"]);
  i != null && N(e, ["controlImageConfig"], cye(i));
  const r = Z(x, ["styleImageConfig"]);
  r != null && N(e, ["styleImageConfig"], r);
  const d = Z(x, ["subjectImageConfig"]);
  return (d != null && N(e, ["subjectImageConfig"], d), e);
}
function W5e(x, t) {
  const e = {},
    n = Z(x, ["mimeType"]);
  n != null && N(e, ["mimeType"], n);
  const a = Z(x, ["voiceSampleAudio"]);
  return (a != null && N(e, ["voiceSampleAudio"], a), e);
}
function qxe(x, t) {
  const e = {},
    n = Z(x, ["safetyAttributes", "categories"]);
  n != null && N(e, ["categories"], n);
  const a = Z(x, ["safetyAttributes", "scores"]);
  a != null && N(e, ["scores"], a);
  const s = Z(x, ["contentType"]);
  return (s != null && N(e, ["contentType"], s), e);
}
function $xe(x, t) {
  const e = {},
    n = Z(x, ["safetyAttributes", "categories"]);
  n != null && N(e, ["categories"], n);
  const a = Z(x, ["safetyAttributes", "scores"]);
  a != null && N(e, ["scores"], a);
  const s = Z(x, ["contentType"]);
  return (s != null && N(e, ["contentType"], s), e);
}
function w5e(x, t) {
  const e = {},
    n = Z(x, ["category"]);
  if ((n != null && N(e, ["category"], n), Z(x, ["method"]) !== void 0))
    throw new Error("method parameter is not supported in Gemini API.");
  const a = Z(x, ["threshold"]);
  return (a != null && N(e, ["threshold"], a), e);
}
function V5e(x, t) {
  const e = {},
    n = Z(x, ["image"]);
  return (n != null && N(e, ["image"], mi(n)), e);
}
function R5e(x, t, e) {
  const n = {},
    a = Z(x, ["mode"]);
  t !== void 0 && a != null && N(t, ["parameters", "mode"], a);
  const s = Z(x, ["maxPredictions"]);
  t !== void 0 && s != null && N(t, ["parameters", "maxPredictions"], s);
  const c = Z(x, ["confidenceThreshold"]);
  t !== void 0 && c != null && N(t, ["parameters", "confidenceThreshold"], c);
  const i = Z(x, ["maskDilation"]);
  t !== void 0 && i != null && N(t, ["parameters", "maskDilation"], i);
  const r = Z(x, ["binaryColorThreshold"]);
  t !== void 0 && r != null && N(t, ["parameters", "binaryColorThreshold"], r);
  const d = Z(x, ["labels"]);
  return (t !== void 0 && d != null && N(t, ["labels"], d), n);
}
function v5e(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["source"]);
  s != null && F5e(s, n);
  const c = Z(t, ["config"]);
  return (c != null && R5e(c, n), n);
}
function X5e(x, t) {
  const e = {},
    n = Z(x, ["predictions"]);
  if (n != null) {
    let a = n;
    (Array.isArray(a) && (a = a.map((s) => Dye(s))),
      N(e, ["generatedMasks"], a));
  }
  return e;
}
function F5e(x, t, e) {
  const n = {},
    a = Z(x, ["prompt"]);
  t !== void 0 && a != null && N(t, ["instances[0]", "prompt"], a);
  const s = Z(x, ["image"]);
  t !== void 0 && s != null && N(t, ["instances[0]", "image"], mi(s));
  const c = Z(x, ["scribbleImage"]);
  return (
    t !== void 0 && c != null && N(t, ["instances[0]", "scribble"], V5e(c)),
    n
  );
}
function E5e(x, t) {
  const e = {},
    n = Z(x, ["speaker"]);
  n != null && N(e, ["speaker"], n);
  const a = Z(x, ["voiceConfig"]);
  return (a != null && N(e, ["voiceConfig"], ane(a)), e);
}
function ene(x, t) {
  const e = {},
    n = Z(x, ["voiceConfig"]);
  n != null && N(e, ["voiceConfig"], ane(n));
  const a = Z(x, ["languageCode"]);
  a != null && N(e, ["languageCode"], a);
  const s = Z(x, ["multiSpeakerVoiceConfig"]);
  return (s != null && N(e, ["multiSpeakerVoiceConfig"], b5e(s)), e);
}
function Y5e(x, t) {
  const e = {},
    n = Z(x, ["retrievalConfig"]);
  n != null && N(e, ["retrievalConfig"], n);
  const a = Z(x, ["functionCallingConfig"]);
  a != null && N(e, ["functionCallingConfig"], Fye(a));
  const s = Z(x, ["includeServerSideToolInvocations"]);
  return (s != null && N(e, ["includeServerSideToolInvocations"], s), e);
}
function k5e(x, t) {
  const e = {},
    n = Z(x, ["retrievalConfig"]);
  n != null && N(e, ["retrievalConfig"], n);
  const a = Z(x, ["functionCallingConfig"]);
  if (
    (a != null && N(e, ["functionCallingConfig"], a),
    Z(x, ["includeServerSideToolInvocations"]) !== void 0)
  )
    throw new Error(
      "includeServerSideToolInvocations parameter is not supported in Vertex AI.",
    );
  return e;
}
function A5e(x, t) {
  const e = {};
  if (Z(x, ["retrieval"]) !== void 0)
    throw new Error("retrieval parameter is not supported in Gemini API.");
  const n = Z(x, ["computerUse"]);
  n != null && N(e, ["computerUse"], n);
  const a = Z(x, ["fileSearch"]);
  a != null && N(e, ["fileSearch"], a);
  const s = Z(x, ["googleSearch"]);
  s != null && N(e, ["googleSearch"], a5e(s));
  const c = Z(x, ["googleMaps"]);
  c != null && N(e, ["googleMaps"], n5e(c));
  const i = Z(x, ["codeExecution"]);
  if (
    (i != null && N(e, ["codeExecution"], i),
    Z(x, ["enterpriseWebSearch"]) !== void 0)
  )
    throw new Error(
      "enterpriseWebSearch parameter is not supported in Gemini API.",
    );
  const r = Z(x, ["functionDeclarations"]);
  if (r != null) {
    let I = r;
    (Array.isArray(I) && (I = I.map((G) => G)),
      N(e, ["functionDeclarations"], I));
  }
  const d = Z(x, ["googleSearchRetrieval"]);
  if (
    (d != null && N(e, ["googleSearchRetrieval"], d),
    Z(x, ["parallelAiSearch"]) !== void 0)
  )
    throw new Error(
      "parallelAiSearch parameter is not supported in Gemini API.",
    );
  const h = Z(x, ["urlContext"]);
  h != null && N(e, ["urlContext"], h);
  const b = Z(x, ["mcpServers"]);
  if (b != null) {
    let I = b;
    (Array.isArray(I) && (I = I.map((G) => G)), N(e, ["mcpServers"], I));
  }
  return e;
}
function tne(x, t) {
  const e = {},
    n = Z(x, ["retrieval"]);
  n != null && N(e, ["retrieval"], n);
  const a = Z(x, ["computerUse"]);
  if ((a != null && N(e, ["computerUse"], a), Z(x, ["fileSearch"]) !== void 0))
    throw new Error("fileSearch parameter is not supported in Vertex AI.");
  const s = Z(x, ["googleSearch"]);
  s != null && N(e, ["googleSearch"], s);
  const c = Z(x, ["googleMaps"]);
  c != null && N(e, ["googleMaps"], c);
  const i = Z(x, ["codeExecution"]);
  i != null && N(e, ["codeExecution"], i);
  const r = Z(x, ["enterpriseWebSearch"]);
  r != null && N(e, ["enterpriseWebSearch"], r);
  const d = Z(x, ["functionDeclarations"]);
  if (d != null) {
    let G = d;
    (Array.isArray(G) && (G = G.map((f) => Eye(f))),
      N(e, ["functionDeclarations"], G));
  }
  const h = Z(x, ["googleSearchRetrieval"]);
  h != null && N(e, ["googleSearchRetrieval"], h);
  const b = Z(x, ["parallelAiSearch"]);
  b != null && N(e, ["parallelAiSearch"], b);
  const I = Z(x, ["urlContext"]);
  if ((I != null && N(e, ["urlContext"], I), Z(x, ["mcpServers"]) !== void 0))
    throw new Error("mcpServers parameter is not supported in Vertex AI.");
  return e;
}
function H5e(x, t) {
  const e = {},
    n = Z(x, ["baseModel"]);
  n != null && N(e, ["baseModel"], n);
  const a = Z(x, ["createTime"]);
  a != null && N(e, ["createTime"], a);
  const s = Z(x, ["updateTime"]);
  return (s != null && N(e, ["updateTime"], s), e);
}
function Q5e(x, t) {
  const e = {},
    n = Z(x, ["labels", "google-vertex-llm-tuning-base-model-id"]);
  n != null && N(e, ["baseModel"], n);
  const a = Z(x, ["createTime"]);
  a != null && N(e, ["createTime"], a);
  const s = Z(x, ["updateTime"]);
  return (s != null && N(e, ["updateTime"], s), e);
}
function J5e(x, t, e) {
  const n = {},
    a = Z(x, ["displayName"]);
  t !== void 0 && a != null && N(t, ["displayName"], a);
  const s = Z(x, ["description"]);
  t !== void 0 && s != null && N(t, ["description"], s);
  const c = Z(x, ["defaultCheckpointId"]);
  return (t !== void 0 && c != null && N(t, ["defaultCheckpointId"], c), n);
}
function _5e(x, t, e) {
  const n = {},
    a = Z(x, ["displayName"]);
  t !== void 0 && a != null && N(t, ["displayName"], a);
  const s = Z(x, ["description"]);
  t !== void 0 && s != null && N(t, ["description"], s);
  const c = Z(x, ["defaultCheckpointId"]);
  return (t !== void 0 && c != null && N(t, ["defaultCheckpointId"], c), n);
}
function L5e(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "name"], tn(x, a));
  const s = Z(t, ["config"]);
  return (s != null && J5e(s, n), n);
}
function C5e(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["config"]);
  return (s != null && _5e(s, n), n);
}
function S5e(x, t, e) {
  const n = {},
    a = Z(x, ["outputGcsUri"]);
  t !== void 0 && a != null && N(t, ["parameters", "storageUri"], a);
  const s = Z(x, ["safetyFilterLevel"]);
  t !== void 0 && s != null && N(t, ["parameters", "safetySetting"], s);
  const c = Z(x, ["personGeneration"]);
  t !== void 0 && c != null && N(t, ["parameters", "personGeneration"], c);
  const i = Z(x, ["includeRaiReason"]);
  t !== void 0 && i != null && N(t, ["parameters", "includeRaiReason"], i);
  const r = Z(x, ["outputMimeType"]);
  t !== void 0 &&
    r != null &&
    N(t, ["parameters", "outputOptions", "mimeType"], r);
  const d = Z(x, ["outputCompressionQuality"]);
  t !== void 0 &&
    d != null &&
    N(t, ["parameters", "outputOptions", "compressionQuality"], d);
  const h = Z(x, ["enhanceInputImage"]);
  t !== void 0 &&
    h != null &&
    N(t, ["parameters", "upscaleConfig", "enhanceInputImage"], h);
  const b = Z(x, ["imagePreservationFactor"]);
  t !== void 0 &&
    b != null &&
    N(t, ["parameters", "upscaleConfig", "imagePreservationFactor"], b);
  const I = Z(x, ["labels"]);
  t !== void 0 && I != null && N(t, ["labels"], I);
  const G = Z(x, ["numberOfImages"]);
  t !== void 0 && G != null && N(t, ["parameters", "sampleCount"], G);
  const f = Z(x, ["mode"]);
  return (t !== void 0 && f != null && N(t, ["parameters", "mode"], f), n);
}
function U5e(x, t, e) {
  const n = {},
    a = Z(t, ["model"]);
  a != null && N(n, ["_url", "model"], tn(x, a));
  const s = Z(t, ["image"]);
  s != null && N(n, ["instances[0]", "image"], mi(s));
  const c = Z(t, ["upscaleFactor"]);
  c != null && N(n, ["parameters", "upscaleConfig", "upscaleFactor"], c);
  const i = Z(t, ["config"]);
  return (i != null && S5e(i, n), n);
}
function T5e(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["predictions"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => UF(c))),
      N(e, ["generatedImages"], s));
  }
  return e;
}
function M5e(x, t) {
  const e = {},
    n = Z(x, ["uri"]);
  n != null && N(e, ["uri"], n);
  const a = Z(x, ["encodedVideo"]);
  a != null && N(e, ["videoBytes"], H1(a));
  const s = Z(x, ["encoding"]);
  return (s != null && N(e, ["mimeType"], s), e);
}
function j5e(x, t) {
  const e = {},
    n = Z(x, ["gcsUri"]);
  n != null && N(e, ["uri"], n);
  const a = Z(x, ["bytesBase64Encoded"]);
  a != null && N(e, ["videoBytes"], H1(a));
  const s = Z(x, ["mimeType"]);
  return (s != null && N(e, ["mimeType"], s), e);
}
function B5e(x, t) {
  const e = {},
    n = Z(x, ["image"]);
  n != null && N(e, ["_self"], mi(n));
  const a = Z(x, ["maskMode"]);
  return (a != null && N(e, ["maskMode"], a), e);
}
function z5e(x, t) {
  const e = {},
    n = Z(x, ["image"]);
  n != null && N(e, ["image"], TF(n));
  const a = Z(x, ["referenceType"]);
  return (a != null && N(e, ["referenceType"], a), e);
}
function K5e(x, t) {
  const e = {},
    n = Z(x, ["image"]);
  n != null && N(e, ["image"], mi(n));
  const a = Z(x, ["referenceType"]);
  return (a != null && N(e, ["referenceType"], a), e);
}
function xne(x, t) {
  const e = {},
    n = Z(x, ["uri"]);
  n != null && N(e, ["uri"], n);
  const a = Z(x, ["videoBytes"]);
  a != null && N(e, ["encodedVideo"], H1(a));
  const s = Z(x, ["mimeType"]);
  return (s != null && N(e, ["encoding"], s), e);
}
function nne(x, t) {
  const e = {},
    n = Z(x, ["uri"]);
  n != null && N(e, ["gcsUri"], n);
  const a = Z(x, ["videoBytes"]);
  a != null && N(e, ["bytesBase64Encoded"], H1(a));
  const s = Z(x, ["mimeType"]);
  return (s != null && N(e, ["mimeType"], s), e);
}
function ane(x, t) {
  const e = {},
    n = Z(x, ["replicatedVoiceConfig"]);
  n != null && N(e, ["replicatedVoiceConfig"], W5e(n));
  const a = Z(x, ["prebuiltVoiceConfig"]);
  return (a != null && N(e, ["prebuiltVoiceConfig"], a), e);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function P5e(x, t) {
  const e = {},
    n = Z(x, ["displayName"]);
  return (t !== void 0 && n != null && N(t, ["displayName"], n), e);
}
function O5e(x) {
  const t = {},
    e = Z(x, ["config"]);
  return (e != null && P5e(e, t), t);
}
function D5e(x, t) {
  const e = {},
    n = Z(x, ["force"]);
  return (t !== void 0 && n != null && N(t, ["_query", "force"], n), e);
}
function q5e(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["_url", "name"], e);
  const n = Z(x, ["config"]);
  return (n != null && D5e(n, t), t);
}
function $5e(x) {
  const t = {},
    e = Z(x, ["name"]);
  return (e != null && N(t, ["_url", "name"], e), t);
}
function eNe(x, t) {
  const e = {},
    n = Z(x, ["customMetadata"]);
  if (t !== void 0 && n != null) {
    let s = n;
    (Array.isArray(s) && (s = s.map((c) => c)), N(t, ["customMetadata"], s));
  }
  const a = Z(x, ["chunkingConfig"]);
  return (t !== void 0 && a != null && N(t, ["chunkingConfig"], a), e);
}
function tNe(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["name"], e);
  const n = Z(x, ["metadata"]);
  n != null && N(t, ["metadata"], n);
  const a = Z(x, ["done"]);
  a != null && N(t, ["done"], a);
  const s = Z(x, ["error"]);
  s != null && N(t, ["error"], s);
  const c = Z(x, ["response"]);
  return (c != null && N(t, ["response"], nNe(c)), t);
}
function xNe(x) {
  const t = {},
    e = Z(x, ["fileSearchStoreName"]);
  e != null && N(t, ["_url", "file_search_store_name"], e);
  const n = Z(x, ["fileName"]);
  n != null && N(t, ["fileName"], n);
  const a = Z(x, ["config"]);
  return (a != null && eNe(a, t), t);
}
function nNe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["parent"]);
  n != null && N(t, ["parent"], n);
  const a = Z(x, ["documentName"]);
  return (a != null && N(t, ["documentName"], a), t);
}
function aNe(x, t) {
  const e = {},
    n = Z(x, ["pageSize"]);
  t !== void 0 && n != null && N(t, ["_query", "pageSize"], n);
  const a = Z(x, ["pageToken"]);
  return (t !== void 0 && a != null && N(t, ["_query", "pageToken"], a), e);
}
function sNe(x) {
  const t = {},
    e = Z(x, ["config"]);
  return (e != null && aNe(e, t), t);
}
function lNe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["nextPageToken"]);
  n != null && N(t, ["nextPageToken"], n);
  const a = Z(x, ["fileSearchStores"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)), N(t, ["fileSearchStores"], s));
  }
  return t;
}
function sne(x, t) {
  const e = {},
    n = Z(x, ["mimeType"]);
  t !== void 0 && n != null && N(t, ["mimeType"], n);
  const a = Z(x, ["displayName"]);
  t !== void 0 && a != null && N(t, ["displayName"], a);
  const s = Z(x, ["customMetadata"]);
  if (t !== void 0 && s != null) {
    let i = s;
    (Array.isArray(i) && (i = i.map((r) => r)), N(t, ["customMetadata"], i));
  }
  const c = Z(x, ["chunkingConfig"]);
  return (t !== void 0 && c != null && N(t, ["chunkingConfig"], c), e);
}
function cNe(x) {
  const t = {},
    e = Z(x, ["fileSearchStoreName"]);
  e != null && N(t, ["_url", "file_search_store_name"], e);
  const n = Z(x, ["config"]);
  return (n != null && sne(n, t), t);
}
function iNe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  return (e != null && N(t, ["sdkHttpResponse"], e), t);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const oNe = "Content-Type",
  rNe = "X-Server-Timeout",
  dNe = "User-Agent",
  BQ = "x-goog-api-client",
  uNe = "1.49.0",
  hNe = `google-genai-sdk/${uNe}`,
  INe = "v1beta1",
  bNe = "v1beta",
  mNe = 5,
  pNe = [408, 429, 500, 502, 503, 504];
class fNe {
  constructor(t) {
    var e, n, a;
    ((this.clientOptions = Object.assign({}, t)),
      (this.customBaseUrl =
        (e = t.httpOptions) === null || e === void 0 ? void 0 : e.baseUrl),
      this.clientOptions.vertexai &&
        (this.clientOptions.project && this.clientOptions.location
          ? (this.clientOptions.apiKey = void 0)
          : this.clientOptions.apiKey &&
            ((this.clientOptions.project = void 0),
            (this.clientOptions.location = void 0))));
    const s = {};
    if (this.clientOptions.vertexai) {
      if (
        (!this.clientOptions.location &&
          !this.clientOptions.apiKey &&
          !this.customBaseUrl &&
          (this.clientOptions.location = "global"),
        !(
          (this.clientOptions.project && this.clientOptions.location) ||
          this.clientOptions.apiKey
        ) && !this.customBaseUrl)
      )
        throw new Error(
          "Authentication is not set up. Please provide either a project and location, or an API key, or a custom base URL.",
        );
      const i = (t.project && t.location) || !!t.apiKey;
      (this.customBaseUrl && !i
        ? ((s.baseUrl = this.customBaseUrl),
          (this.clientOptions.project = void 0),
          (this.clientOptions.location = void 0))
        : this.clientOptions.apiKey || this.clientOptions.location === "global"
          ? (s.baseUrl = "https://aiplatform.googleapis.com/")
          : this.clientOptions.project &&
              this.clientOptions.location &&
              this.clientOptions.location === "us"
            ? (s.baseUrl = `https://aiplatform.${this.clientOptions.location}.rep.googleapis.com/`)
            : this.clientOptions.project &&
              this.clientOptions.location &&
              (s.baseUrl = `https://${this.clientOptions.location}-aiplatform.googleapis.com/`),
        (s.apiVersion =
          (n = this.clientOptions.apiVersion) !== null && n !== void 0
            ? n
            : INe));
    } else
      (this.clientOptions.apiKey ||
        console.warn("API key should be set when using the Gemini API."),
        (s.apiVersion =
          (a = this.clientOptions.apiVersion) !== null && a !== void 0
            ? a
            : bNe),
        (s.baseUrl = "https://generativelanguage.googleapis.com/"));
    ((s.headers = this.getDefaultHeaders()),
      (this.clientOptions.httpOptions = s),
      t.httpOptions &&
        (this.clientOptions.httpOptions = this.patchHttpOptions(
          s,
          t.httpOptions,
        )));
  }
  isVertexAI() {
    var t;
    return (t = this.clientOptions.vertexai) !== null && t !== void 0 ? t : !1;
  }
  getProject() {
    return this.clientOptions.project;
  }
  getLocation() {
    return this.clientOptions.location;
  }
  getCustomBaseUrl() {
    return this.customBaseUrl;
  }
  async getAuthHeaders() {
    const t = new Headers();
    return (await this.clientOptions.auth.addAuthHeaders(t), t);
  }
  getApiVersion() {
    if (
      this.clientOptions.httpOptions &&
      this.clientOptions.httpOptions.apiVersion !== void 0
    )
      return this.clientOptions.httpOptions.apiVersion;
    throw new Error("API version is not set.");
  }
  getBaseUrl() {
    if (
      this.clientOptions.httpOptions &&
      this.clientOptions.httpOptions.baseUrl !== void 0
    )
      return this.clientOptions.httpOptions.baseUrl;
    throw new Error("Base URL is not set.");
  }
  getRequestUrl() {
    return this.getRequestUrlInternal(this.clientOptions.httpOptions);
  }
  getHeaders() {
    if (
      this.clientOptions.httpOptions &&
      this.clientOptions.httpOptions.headers !== void 0
    )
      return this.clientOptions.httpOptions.headers;
    throw new Error("Headers are not set.");
  }
  getRequestUrlInternal(t) {
    if (!t || t.baseUrl === void 0 || t.apiVersion === void 0)
      throw new Error("HTTP options are not correctly set.");
    const n = [t.baseUrl.endsWith("/") ? t.baseUrl.slice(0, -1) : t.baseUrl];
    return (
      t.apiVersion && t.apiVersion !== "" && n.push(t.apiVersion),
      n.join("/")
    );
  }
  getBaseResourcePath() {
    return `projects/${this.clientOptions.project}/locations/${this.clientOptions.location}`;
  }
  getApiKey() {
    return this.clientOptions.apiKey;
  }
  getWebsocketBaseUrl() {
    const t = this.getBaseUrl(),
      e = new URL(t);
    return ((e.protocol = e.protocol == "http:" ? "ws" : "wss"), e.toString());
  }
  setBaseUrl(t) {
    if (this.clientOptions.httpOptions)
      this.clientOptions.httpOptions.baseUrl = t;
    else throw new Error("HTTP options are not correctly set.");
  }
  constructUrl(t, e, n) {
    const a = [this.getRequestUrlInternal(e)];
    return (
      n && a.push(this.getBaseResourcePath()),
      t !== "" && a.push(t),
      new URL(`${a.join("/")}`)
    );
  }
  shouldPrependVertexProjectPath(t, e) {
    return !(
      (e.baseUrl && e.baseUrlResourceScope === _Q.COLLECTION) ||
      this.clientOptions.apiKey ||
      !this.clientOptions.vertexai ||
      t.path.startsWith("projects/") ||
      (t.httpMethod === "GET" && t.path.startsWith("publishers/google/models"))
    );
  }
  async request(t) {
    let e = this.clientOptions.httpOptions;
    t.httpOptions &&
      (e = this.patchHttpOptions(
        this.clientOptions.httpOptions,
        t.httpOptions,
      ));
    const n = this.shouldPrependVertexProjectPath(t, e),
      a = this.constructUrl(t.path, e, n);
    if (t.queryParams)
      for (const [c, i] of Object.entries(t.queryParams))
        a.searchParams.append(c, String(i));
    let s = {};
    if (t.httpMethod === "GET") {
      if (t.body && t.body !== "{}")
        throw new Error(
          "Request body should be empty for GET request, but got non empty request body",
        );
    } else s.body = t.body;
    return (
      (s = await this.includeExtraHttpOptionsToRequestInit(
        s,
        e,
        a.toString(),
        t.abortSignal,
      )),
      this.unaryApiCall(a, s, t.httpMethod)
    );
  }
  patchHttpOptions(t, e) {
    const n = JSON.parse(JSON.stringify(t));
    for (const [a, s] of Object.entries(e))
      typeof s == "object"
        ? (n[a] = Object.assign(Object.assign({}, n[a]), s))
        : s !== void 0 && (n[a] = s);
    return n;
  }
  async requestStream(t) {
    let e = this.clientOptions.httpOptions;
    t.httpOptions &&
      (e = this.patchHttpOptions(
        this.clientOptions.httpOptions,
        t.httpOptions,
      ));
    const n = this.shouldPrependVertexProjectPath(t, e),
      a = this.constructUrl(t.path, e, n);
    (!a.searchParams.has("alt") || a.searchParams.get("alt") !== "sse") &&
      a.searchParams.set("alt", "sse");
    let s = {};
    return (
      (s.body = t.body),
      (s = await this.includeExtraHttpOptionsToRequestInit(
        s,
        e,
        a.toString(),
        t.abortSignal,
      )),
      this.streamApiCall(a, s, t.httpMethod)
    );
  }
  async includeExtraHttpOptionsToRequestInit(t, e, n, a) {
    if ((e && e.timeout) || a) {
      const s = new AbortController(),
        c = s.signal;
      if (e.timeout && e?.timeout > 0) {
        const i = setTimeout(() => s.abort(), e.timeout);
        i && typeof i.unref == "function" && i.unref();
      }
      (a &&
        a.addEventListener("abort", () => {
          s.abort();
        }),
        (t.signal = c));
    }
    return (
      e && e.extraBody !== null && GNe(t, e.extraBody),
      (t.headers = await this.getHeadersInternal(e, n)),
      t
    );
  }
  async unaryApiCall(t, e, n) {
    return this.apiCall(
      t.toString(),
      Object.assign(Object.assign({}, e), { method: n }),
    )
      .then(async (a) => (await pz(a), new SQ(a)))
      .catch((a) => {
        throw a instanceof Error ? a : new Error(JSON.stringify(a));
      });
  }
  async streamApiCall(t, e, n) {
    return this.apiCall(
      t.toString(),
      Object.assign(Object.assign({}, e), { method: n }),
    )
      .then(async (a) => (await pz(a), this.processStreamResponse(a)))
      .catch((a) => {
        throw a instanceof Error ? a : new Error(JSON.stringify(a));
      });
  }
  processStreamResponse(t) {
    return xi(this, arguments, function* () {
      var n;
      const a = (n = t?.body) === null || n === void 0 ? void 0 : n.getReader(),
        s = new TextDecoder("utf-8");
      if (!a) throw new Error("Response body is empty");
      try {
        let c = "";
        const i = "data:",
          r = [
            `

`,
            "\r\r",
            `\r
\r
`,
          ];
        for (;;) {
          const { done: d, value: h } = yield Mt(a.read());
          if (d) {
            if (c.trim().length > 0)
              throw new Error("Incomplete JSON segment at the end");
            break;
          }
          const b = s.decode(h, { stream: !0 });
          try {
            const f = JSON.parse(b);
            if ("error" in f) {
              const W = JSON.parse(JSON.stringify(f.error)),
                V = W.status,
                v = W.code,
                F = `got status: ${V}. ${JSON.stringify(f)}`;
              if (v >= 400 && v < 600) throw new SF({ message: F, status: v });
            }
          } catch (f) {
            if (f.name === "ApiError") throw f;
          }
          c += b;
          let I = -1,
            G = 0;
          for (;;) {
            ((I = -1), (G = 0));
            for (const V of r) {
              const v = c.indexOf(V);
              v !== -1 && (I === -1 || v < I) && ((I = v), (G = V.length));
            }
            if (I === -1) break;
            const f = c.substring(0, I);
            c = c.substring(I + G);
            const W = f.trim();
            if (W.startsWith(i)) {
              const V = W.substring(i.length).trim();
              try {
                const v = new Response(V, {
                  headers: t?.headers,
                  status: t?.status,
                  statusText: t?.statusText,
                });
                yield yield Mt(new SQ(v));
              } catch (v) {
                throw new Error(`exception parsing stream chunk ${V}. ${v}`);
              }
            }
          }
        }
      } finally {
        a.releaseLock();
      }
    });
  }
  async apiCall(t, e) {
    var n;
    if (
      !this.clientOptions.httpOptions ||
      !this.clientOptions.httpOptions.retryOptions
    )
      return fetch(t, e);
    const a = this.clientOptions.httpOptions.retryOptions;
    return jfe(
      async () => {
        const c = await fetch(t, e);
        if (c.ok) return c;
        throw pNe.includes(c.status)
          ? new Error(`Retryable HTTP Error: ${c.statusText}`)
          : new kxe.AbortError(
              `Non-retryable exception ${c.statusText} sending request`,
            );
      },
      { retries: ((n = a.attempts) !== null && n !== void 0 ? n : mNe) - 1 },
    );
  }
  getDefaultHeaders() {
    const t = {},
      e = hNe + " " + this.clientOptions.userAgentExtra;
    return ((t[dNe] = e), (t[BQ] = e), (t[oNe] = "application/json"), t);
  }
  async getHeadersInternal(t, e) {
    const n = new Headers();
    if (t && t.headers) {
      for (const [a, s] of Object.entries(t.headers)) n.append(a, s);
      t.timeout &&
        t.timeout > 0 &&
        n.append(rNe, String(Math.ceil(t.timeout / 1e3)));
    }
    return (await this.clientOptions.auth.addAuthHeaders(n, e), n);
  }
  getFileName(t) {
    var e;
    let n = "";
    return (
      typeof t == "string" &&
        ((n = t.replace(/[/\\]+$/, "")),
        (n = (e = n.split(/[/\\]/).pop()) !== null && e !== void 0 ? e : "")),
      n
    );
  }
  async uploadFile(t, e) {
    var n;
    const a = {};
    (e != null &&
      ((a.mimeType = e.mimeType),
      (a.name = e.name),
      (a.displayName = e.displayName)),
      a.name && !a.name.startsWith("files/") && (a.name = `files/${a.name}`));
    const s = this.clientOptions.uploader,
      c = await s.stat(t);
    a.sizeBytes = String(c.size);
    const i = (n = e?.mimeType) !== null && n !== void 0 ? n : c.type;
    if (i === void 0 || i === "")
      throw new Error(
        "Can not determine mimeType. Please provide mimeType in the config.",
      );
    a.mimeType = i;
    const r = { file: a },
      d = this.getFileName(t),
      h = k0("upload/v1beta/files", r._url),
      b = await this.fetchUploadUrl(
        h,
        a.sizeBytes,
        a.mimeType,
        d,
        r,
        e?.httpOptions,
      );
    return s.upload(t, b, this);
  }
  async uploadFileToFileSearchStore(t, e, n) {
    var a;
    const s = this.clientOptions.uploader,
      c = await s.stat(e),
      i = String(c.size),
      r = (a = n?.mimeType) !== null && a !== void 0 ? a : c.type;
    if (r === void 0 || r === "")
      throw new Error(
        "Can not determine mimeType. Please provide mimeType in the config.",
      );
    const d = `upload/v1beta/${t}:uploadToFileSearchStore`,
      h = this.getFileName(e),
      b = {};
    n != null && sne(n, b);
    const I = await this.fetchUploadUrl(d, i, r, h, b, n?.httpOptions);
    return s.uploadToFileSearchStore(e, I, this);
  }
  async downloadFile(t) {
    await this.clientOptions.downloader.download(t, this);
  }
  async fetchUploadUrl(t, e, n, a, s, c) {
    var i;
    let r = {};
    c
      ? (r = c)
      : (r = {
          apiVersion: "",
          headers: Object.assign(
            {
              "Content-Type": "application/json",
              "X-Goog-Upload-Protocol": "resumable",
              "X-Goog-Upload-Command": "start",
              "X-Goog-Upload-Header-Content-Length": `${e}`,
              "X-Goog-Upload-Header-Content-Type": `${n}`,
            },
            a ? { "X-Goog-Upload-File-Name": a } : {},
          ),
        });
    const d = await this.request({
      path: t,
      body: JSON.stringify(s),
      httpMethod: "POST",
      httpOptions: r,
    });
    if (!d || !d?.headers)
      throw new Error(
        "Server did not return an HttpResponse or the returned HttpResponse did not have headers.",
      );
    const h =
      (i = d?.headers) === null || i === void 0
        ? void 0
        : i["x-goog-upload-url"];
    if (h === void 0)
      throw new Error(
        "Failed to get upload url. Server did not return the x-google-upload-url in the headers",
      );
    return h;
  }
}
async function pz(x) {
  var t;
  if (x === void 0) throw new Error("response is undefined");
  if (!x.ok) {
    const e = x.status;
    let n;
    !((t = x.headers.get("content-type")) === null || t === void 0) &&
    t.includes("application/json")
      ? (n = await x.json())
      : (n = {
          error: {
            message: await x.text(),
            code: x.status,
            status: x.statusText,
          },
        });
    const a = JSON.stringify(n);
    throw e >= 400 && e < 600
      ? new SF({ message: a, status: e })
      : new Error(a);
  }
}
function GNe(x, t) {
  if (!t || Object.keys(t).length === 0) return;
  if (x.body instanceof Blob) {
    console.warn(
      "includeExtraBodyToRequestInit: extraBody provided but current request body is a Blob. extraBody will be ignored as merging is not supported for Blob bodies.",
    );
    return;
  }
  let e = {};
  if (typeof x.body == "string" && x.body.length > 0)
    try {
      const s = JSON.parse(x.body);
      if (typeof s == "object" && s !== null && !Array.isArray(s)) e = s;
      else {
        console.warn(
          "includeExtraBodyToRequestInit: Original request body is valid JSON but not a non-array object. Skip applying extraBody to the request body.",
        );
        return;
      }
    } catch {
      console.warn(
        "includeExtraBodyToRequestInit: Original request body is not valid JSON. Skip applying extraBody to the request body.",
      );
      return;
    }
  function n(s, c) {
    const i = Object.assign({}, s);
    for (const r in c)
      if (Object.prototype.hasOwnProperty.call(c, r)) {
        const d = c[r],
          h = i[r];
        d &&
        typeof d == "object" &&
        !Array.isArray(d) &&
        h &&
        typeof h == "object" &&
        !Array.isArray(h)
          ? (i[r] = n(h, d))
          : (h &&
              d &&
              typeof h != typeof d &&
              console.warn(
                `includeExtraBodyToRequestInit:deepMerge: Type mismatch for key "${r}". Original type: ${typeof h}, New type: ${typeof d}. Overwriting.`,
              ),
            (i[r] = d));
      }
    return i;
  }
  const a = n(e, t);
  x.body = JSON.stringify(a);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const gNe = "mcp_used/unknown";
let ZNe = !1;
function lne(x) {
  for (const t of x)
    if (yNe(t) || (typeof t == "object" && "inputSchema" in t)) return !0;
  return ZNe;
}
function cne(x) {
  var t;
  const e = (t = x[BQ]) !== null && t !== void 0 ? t : "";
  x[BQ] = (e + ` ${gNe}`).trimStart();
}
function yNe(x) {
  return x !== null && typeof x == "object" && x instanceof M8;
}
function NNe(x) {
  return xi(this, arguments, function* (e, n = 100) {
    let a,
      s = 0;
    for (; s < n;) {
      const c = yield Mt(e.listTools({ cursor: a }));
      for (const i of c.tools) (yield yield Mt(i), s++);
      if (!c.nextCursor) break;
      a = c.nextCursor;
    }
  });
}
class M8 {
  constructor(t = [], e) {
    ((this.mcpTools = []),
      (this.functionNameToMcpClient = {}),
      (this.mcpClients = t),
      (this.config = e));
  }
  static create(t, e) {
    return new M8(t, e);
  }
  async initialize() {
    var t, e, n, a;
    if (this.mcpTools.length > 0) return;
    const s = {},
      c = [];
    for (const h of this.mcpClients)
      try {
        for (
          var i = !0, r = ((e = void 0), ni(NNe(h))), d;
          (d = await r.next()), (t = d.done), !t;
          i = !0
        ) {
          ((a = d.value), (i = !1));
          const b = a;
          c.push(b);
          const I = b.name;
          if (s[I])
            throw new Error(
              `Duplicate function name ${I} found in MCP tools. Please ensure function names are unique.`,
            );
          s[I] = h;
        }
      } catch (b) {
        e = { error: b };
      } finally {
        try {
          !i && !t && (n = r.return) && (await n.call(r));
        } finally {
          if (e) throw e.error;
        }
      }
    ((this.mcpTools = c), (this.functionNameToMcpClient = s));
  }
  async tool() {
    return (await this.initialize(), kGe(this.mcpTools, this.config));
  }
  async callTool(t) {
    await this.initialize();
    const e = [];
    for (const n of t)
      if (n.name in this.functionNameToMcpClient) {
        const a = this.functionNameToMcpClient[n.name];
        let s;
        this.config.timeout && (s = { timeout: this.config.timeout });
        const c = await a.callTool(
          { name: n.name, arguments: n.args },
          void 0,
          s,
        );
        e.push({
          functionResponse: {
            name: n.name,
            response: c.isError ? { error: c } : c,
          },
        });
      }
    return e;
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ async function WNe(x, t, e) {
  const n = new wGe();
  let a;
  (e.data instanceof Blob
    ? (a = JSON.parse(await e.data.text()))
    : (a = JSON.parse(e.data)),
    Object.assign(n, a),
    t(n));
}
class wNe {
  constructor(t, e, n) {
    ((this.apiClient = t), (this.auth = e), (this.webSocketFactory = n));
  }
  async connect(t) {
    var e, n;
    if (this.apiClient.isVertexAI())
      throw new Error("Live music is not supported for Vertex AI.");
    console.warn(
      "Live music generation is experimental and may change in future versions.",
    );
    const a = this.apiClient.getWebsocketBaseUrl(),
      s = this.apiClient.getApiVersion(),
      c = vNe(this.apiClient.getDefaultHeaders()),
      i = this.apiClient.getApiKey(),
      r = `${a}/ws/google.ai.generativelanguage.${s}.GenerativeService.BidiGenerateMusic?key=${i}`;
    let d = () => {};
    const h = new Promise((y) => {
        d = y;
      }),
      b = t.callbacks,
      I = function () {
        d({});
      },
      G = this.apiClient,
      f = {
        onopen: I,
        onmessage: (y) => {
          WNe(G, b.onmessage, y);
        },
        onerror:
          (e = b?.onerror) !== null && e !== void 0 ? e : function (y) {},
        onclose:
          (n = b?.onclose) !== null && n !== void 0 ? n : function (y) {},
      },
      W = this.webSocketFactory.create(r, RNe(c), f);
    (W.connect(), await h);
    const F = { setup: { model: tn(this.apiClient, t.model) } };
    return (W.send(JSON.stringify(F)), new VNe(W, this.apiClient));
  }
}
class VNe {
  constructor(t, e) {
    ((this.conn = t), (this.apiClient = e));
  }
  async setWeightedPrompts(t) {
    if (!t.weightedPrompts || Object.keys(t.weightedPrompts).length === 0)
      throw new Error(
        "Weighted prompts must be set and contain at least one entry.",
      );
    const e = LZe(t);
    this.conn.send(JSON.stringify({ clientContent: e }));
  }
  async setMusicGenerationConfig(t) {
    t.musicGenerationConfig || (t.musicGenerationConfig = {});
    const e = _Ze(t);
    this.conn.send(JSON.stringify(e));
  }
  sendPlaybackControl(t) {
    const e = { playbackControl: t };
    this.conn.send(JSON.stringify(e));
  }
  play() {
    this.sendPlaybackControl(db.PLAY);
  }
  pause() {
    this.sendPlaybackControl(db.PAUSE);
  }
  stop() {
    this.sendPlaybackControl(db.STOP);
  }
  resetContext() {
    this.sendPlaybackControl(db.RESET_CONTEXT);
  }
  close() {
    this.conn.close();
  }
}
function RNe(x) {
  const t = {};
  return (
    x.forEach((e, n) => {
      t[n] = e;
    }),
    t
  );
}
function vNe(x) {
  const t = new Headers();
  for (const [e, n] of Object.entries(x)) t.append(e, n);
  return t;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const XNe =
  "FunctionResponse request must have an `id` field from the response of a ToolCall.FunctionalCalls in Google AI.";
async function FNe(x, t, e) {
  const n = new WGe();
  let a;
  e.data instanceof Blob
    ? (a = await e.data.text())
    : e.data instanceof ArrayBuffer
      ? (a = new TextDecoder().decode(e.data))
      : (a = e.data);
  const s = JSON.parse(a);
  if (x.isVertexAI()) {
    const c = UZe(s);
    Object.assign(n, c);
  } else Object.assign(n, s);
  t(n);
}
class ENe {
  constructor(t, e, n) {
    ((this.apiClient = t),
      (this.auth = e),
      (this.webSocketFactory = n),
      (this.music = new wNe(this.apiClient, this.auth, this.webSocketFactory)));
  }
  async connect(t) {
    var e, n, a, s, c, i;
    if (t.config && t.config.httpOptions)
      throw new Error(
        "The Live module does not support httpOptions at request-level in LiveConnectConfig yet. Please use the client-level httpOptions configuration instead.",
      );
    const r = this.apiClient.getWebsocketBaseUrl(),
      d = this.apiClient.getApiVersion();
    let h;
    const b = this.apiClient.getHeaders();
    t.config && t.config.tools && lne(t.config.tools) && cne(b);
    const I = HNe(b);
    if (this.apiClient.isVertexAI()) {
      const H = this.apiClient.getProject(),
        Q = this.apiClient.getLocation(),
        _ = this.apiClient.getApiKey(),
        M = (!!H && !!Q) || !!_;
      this.apiClient.getCustomBaseUrl() && !M
        ? (h = r)
        : ((h = `${r}/ws/google.cloud.aiplatform.${d}.LlmBidiService/BidiGenerateContent`),
          await this.auth.addAuthHeaders(I, h));
    } else {
      const H = this.apiClient.getApiKey();
      let Q = "BidiGenerateContent",
        _ = "key";
      (H?.startsWith("auth_tokens/") &&
        (console.warn(
          "Warning: Ephemeral token support is experimental and may change in future versions.",
        ),
        d !== "v1alpha" &&
          console.warn(
            "Warning: The SDK's ephemeral token support is in v1alpha only. Please use const ai = new GoogleGenAI({apiKey: token.name, httpOptions: { apiVersion: 'v1alpha' }}); before session connection.",
          ),
        (Q = "BidiGenerateContentConstrained"),
        (_ = "access_token")),
        (h = `${r}/ws/google.ai.generativelanguage.${d}.GenerativeService.${Q}?${_}=${H}`));
    }
    let G = () => {};
    const f = new Promise((H) => {
        G = H;
      }),
      W = t.callbacks,
      V = function () {
        var H;
        ((H = W?.onopen) === null || H === void 0 || H.call(W), G({}));
      },
      v = this.apiClient,
      F = {
        onopen: V,
        onmessage: (H) => {
          FNe(v, W.onmessage, H);
        },
        onerror:
          (e = W?.onerror) !== null && e !== void 0 ? e : function (H) {},
        onclose:
          (n = W?.onclose) !== null && n !== void 0 ? n : function (H) {},
      },
      y = this.webSocketFactory.create(h, ANe(I), F);
    (y.connect(), await f);
    let X = tn(this.apiClient, t.model);
    if (this.apiClient.isVertexAI() && X.startsWith("publishers/")) {
      const H = this.apiClient.getProject(),
        Q = this.apiClient.getLocation();
      H && Q && (X = `projects/${H}/locations/${Q}/` + X);
    }
    let w = {};
    (this.apiClient.isVertexAI() &&
      ((a = t.config) === null || a === void 0
        ? void 0
        : a.responseModalities) === void 0 &&
      (t.config === void 0
        ? (t.config = { responseModalities: [dg.AUDIO] })
        : (t.config.responseModalities = [dg.AUDIO])),
      !((s = t.config) === null || s === void 0) &&
        s.generationConfig &&
        console.warn(
          "Setting `LiveConnectConfig.generation_config` is deprecated, please set the fields on `LiveConnectConfig` directly. This will become an error in a future version (not before Q3 2025).",
        ));
    const R =
        (i = (c = t.config) === null || c === void 0 ? void 0 : c.tools) !==
          null && i !== void 0
          ? i
          : [],
      E = [];
    for (const H of R)
      if (this.isCallableTool(H)) {
        const Q = H;
        E.push(await Q.tool());
      } else E.push(H);
    E.length > 0 && (t.config.tools = E);
    const Y = { model: X, config: t.config, callbacks: t.callbacks };
    return (
      this.apiClient.isVertexAI()
        ? (w = JZe(this.apiClient, Y))
        : (w = QZe(this.apiClient, Y)),
      delete w.config,
      y.send(JSON.stringify(w)),
      new kNe(y, this.apiClient)
    );
  }
  isCallableTool(t) {
    return "callTool" in t && typeof t.callTool == "function";
  }
}
const YNe = { turnComplete: !0 };
class kNe {
  constructor(t, e) {
    ((this.conn = t), (this.apiClient = e));
  }
  tLiveClientContent(t, e) {
    if (e.turns !== null && e.turns !== void 0) {
      let n = [];
      try {
        ((n = F2(e.turns)), t.isVertexAI() || (n = n.map((a) => oZ(a))));
      } catch {
        throw new Error(
          `Failed to parse client content "turns", type: '${typeof e.turns}'`,
        );
      }
      return { clientContent: { turns: n, turnComplete: e.turnComplete } };
    }
    return { clientContent: { turnComplete: e.turnComplete } };
  }
  tLiveClienttToolResponse(t, e) {
    let n = [];
    if (e.functionResponses == null)
      throw new Error("functionResponses is required.");
    if (
      (Array.isArray(e.functionResponses)
        ? (n = e.functionResponses)
        : (n = [e.functionResponses]),
      n.length === 0)
    )
      throw new Error("functionResponses is required.");
    for (const s of n) {
      if (
        typeof s != "object" ||
        s === null ||
        !("name" in s) ||
        !("response" in s)
      )
        throw new Error(
          `Could not parse function response, type '${typeof s}'.`,
        );
      if (!t.isVertexAI() && !("id" in s)) throw new Error(XNe);
    }
    return { toolResponse: { functionResponses: n } };
  }
  sendClientContent(t) {
    t = Object.assign(Object.assign({}, YNe), t);
    const e = this.tLiveClientContent(this.apiClient, t);
    this.conn.send(JSON.stringify(e));
  }
  sendRealtimeInput(t) {
    let e = {};
    (this.apiClient.isVertexAI()
      ? (e = { realtimeInput: SZe(t) })
      : (e = { realtimeInput: CZe(t) }),
      this.conn.send(JSON.stringify(e)));
  }
  sendToolResponse(t) {
    if (t.functionResponses == null)
      throw new Error("Tool response parameters are required.");
    const e = this.tLiveClienttToolResponse(this.apiClient, t);
    this.conn.send(JSON.stringify(e));
  }
  close() {
    this.conn.close();
  }
}
function ANe(x) {
  const t = {};
  return (
    x.forEach((e, n) => {
      t[n] = e;
    }),
    t
  );
}
function HNe(x) {
  const t = new Headers();
  for (const [e, n] of Object.entries(x)) t.append(e, n);
  return t;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const fz = 10;
function Gz(x) {
  var t, e, n;
  if (
    !((t = x?.automaticFunctionCalling) === null || t === void 0) &&
    t.disable
  )
    return !0;
  let a = !1;
  for (const c of (e = x?.tools) !== null && e !== void 0 ? e : [])
    if (Hb(c)) {
      a = !0;
      break;
    }
  if (!a) return !0;
  const s =
    (n = x?.automaticFunctionCalling) === null || n === void 0
      ? void 0
      : n.maximumRemoteCalls;
  return (s && (s < 0 || !Number.isInteger(s))) || s == 0
    ? (console.warn(
        "Invalid maximumRemoteCalls value provided for automatic function calling. Disabled automatic function calling. Please provide a valid integer value greater than 0. maximumRemoteCalls provided:",
        s,
      ),
      !0)
    : !1;
}
function Hb(x) {
  return "callTool" in x && typeof x.callTool == "function";
}
function QNe(x) {
  var t, e, n;
  return (n =
    (e = (t = x.config) === null || t === void 0 ? void 0 : t.tools) === null ||
    e === void 0
      ? void 0
      : e.some((a) => Hb(a))) !== null && n !== void 0
    ? n
    : !1;
}
function gz(x) {
  var t;
  const e = [];
  return (
    !((t = x?.config) === null || t === void 0) &&
      t.tools &&
      x.config.tools.forEach((n, a) => {
        if (Hb(n)) return;
        const s = n;
        s.functionDeclarations &&
          s.functionDeclarations.length > 0 &&
          e.push(a);
      }),
    e
  );
}
function Zz(x) {
  var t;
  return !(
    !((t = x?.automaticFunctionCalling) === null || t === void 0) &&
    t.ignoreCallHistory
  );
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class JNe extends Mr {
  constructor(t) {
    (super(),
      (this.apiClient = t),
      (this.embedContent = async (e) => {
        if (!this.apiClient.isVertexAI())
          return await this.embedContentInternal(e);
        if (
          (e.model.includes("gemini") && e.model !== "gemini-embedding-001") ||
          e.model.includes("maas")
        ) {
          const a = F2(e.contents);
          if (a.length > 1)
            throw new Error(
              "The embedContent API for this model only supports one content at a time.",
            );
          const s = Object.assign(Object.assign({}, e), {
            content: a[0],
            embeddingApiType: d3.EMBED_CONTENT,
          });
          return await this.embedContentInternal(s);
        } else {
          const a = Object.assign(Object.assign({}, e), {
            embeddingApiType: d3.PREDICT,
          });
          return await this.embedContentInternal(a);
        }
      }),
      (this.generateContent = async (e) => {
        var n, a, s, c, i;
        const r = await this.processParamsMaybeAddMcpUsage(e);
        if ((this.maybeMoveToResponseJsonSchem(e), !QNe(e) || Gz(e.config)))
          return await this.generateContentInternal(r);
        const d = gz(e);
        if (d.length > 0) {
          const W = d.map((V) => `tools[${V}]`).join(", ");
          throw new Error(
            `Automatic function calling with CallableTools (or MCP objects) and basic FunctionDeclarations is not yet supported. Incompatible tools found at ${W}.`,
          );
        }
        let h, b;
        const I = F2(r.contents),
          G =
            (s =
              (a =
                (n = r.config) === null || n === void 0
                  ? void 0
                  : n.automaticFunctionCalling) === null || a === void 0
                ? void 0
                : a.maximumRemoteCalls) !== null && s !== void 0
              ? s
              : fz;
        let f = 0;
        for (
          ;
          f < G &&
          ((h = await this.generateContentInternal(r)),
          !(!h.functionCalls || h.functionCalls.length === 0));
        ) {
          const W = h.candidates[0].content,
            V = [];
          for (const v of (i =
            (c = e.config) === null || c === void 0 ? void 0 : c.tools) !==
            null && i !== void 0
            ? i
            : [])
            if (Hb(v)) {
              const y = await v.callTool(h.functionCalls);
              V.push(...y);
            }
          (f++,
            (b = { role: "user", parts: V }),
            (r.contents = F2(r.contents)),
            r.contents.push(W),
            r.contents.push(b),
            Zz(r.config) && (I.push(W), I.push(b)));
        }
        return (Zz(r.config) && (h.automaticFunctionCallingHistory = I), h);
      }),
      (this.generateContentStream = async (e) => {
        var n, a, s, c, i;
        if ((this.maybeMoveToResponseJsonSchem(e), Gz(e.config))) {
          const b = await this.processParamsMaybeAddMcpUsage(e);
          return await this.generateContentStreamInternal(b);
        }
        const r = gz(e);
        if (r.length > 0) {
          const b = r.map((I) => `tools[${I}]`).join(", ");
          throw new Error(
            `Incompatible tools found at ${b}. Automatic function calling with CallableTools (or MCP objects) and basic FunctionDeclarations" is not yet supported.`,
          );
        }
        const d =
            (s =
              (a =
                (n = e?.config) === null || n === void 0
                  ? void 0
                  : n.toolConfig) === null || a === void 0
                ? void 0
                : a.functionCallingConfig) === null || s === void 0
              ? void 0
              : s.streamFunctionCallArguments,
          h =
            (i =
              (c = e?.config) === null || c === void 0
                ? void 0
                : c.automaticFunctionCalling) === null || i === void 0
              ? void 0
              : i.disable;
        if (d && !h)
          throw new Error(
            "Running in streaming mode with 'streamFunctionCallArguments' enabled, this feature is not compatible with automatic function calling (AFC). Please set 'config.automaticFunctionCalling.disable' to true to disable AFC or leave 'config.toolConfig.functionCallingConfig.streamFunctionCallArguments' to be undefined or set to false to disable streaming function call arguments feature.",
          );
        return await this.processAfcStream(e);
      }),
      (this.generateImages = async (e) =>
        await this.generateImagesInternal(e).then((n) => {
          var a;
          let s;
          const c = [];
          if (n?.generatedImages)
            for (const r of n.generatedImages)
              r &&
              r?.safetyAttributes &&
              ((a = r?.safetyAttributes) === null || a === void 0
                ? void 0
                : a.contentType) === "Positive Prompt"
                ? (s = r?.safetyAttributes)
                : c.push(r);
          let i;
          return (
            s
              ? (i = {
                  generatedImages: c,
                  positivePromptSafetyAttributes: s,
                  sdkHttpResponse: n.sdkHttpResponse,
                })
              : (i = {
                  generatedImages: c,
                  sdkHttpResponse: n.sdkHttpResponse,
                }),
            i
          );
        })),
      (this.list = async (e) => {
        var n;
        const c = {
          config: Object.assign(
            Object.assign({}, { queryBase: !0 }),
            e?.config,
          ),
        };
        if (this.apiClient.isVertexAI() && !c.config.queryBase) {
          if (!((n = c.config) === null || n === void 0) && n.filter)
            throw new Error(
              "Filtering tuned models list for Vertex AI is not currently supported",
            );
          c.config.filter = "labels.tune-type:*";
        }
        return new Th(
          Jr.PAGED_ITEM_MODELS,
          (i) => this.listInternal(i),
          await this.listInternal(c),
          c,
        );
      }),
      (this.editImage = async (e) => {
        const n = {
          model: e.model,
          prompt: e.prompt,
          referenceImages: [],
          config: e.config,
        };
        return (
          e.referenceImages &&
            e.referenceImages &&
            (n.referenceImages = e.referenceImages.map((a) =>
              a.toReferenceImageAPI(),
            )),
          await this.editImageInternal(n)
        );
      }),
      (this.upscaleImage = async (e) => {
        let n = { numberOfImages: 1, mode: "upscale" };
        e.config && (n = Object.assign(Object.assign({}, n), e.config));
        const a = {
          model: e.model,
          image: e.image,
          upscaleFactor: e.upscaleFactor,
          config: n,
        };
        return await this.upscaleImageInternal(a);
      }),
      (this.generateVideos = async (e) => {
        var n, a, s, c, i, r;
        if ((e.prompt || e.image || e.video) && e.source)
          throw new Error(
            "Source and prompt/image/video are mutually exclusive. Please only use source.",
          );
        return (
          this.apiClient.isVertexAI() ||
            (!((n = e.video) === null || n === void 0) &&
            n.uri &&
            !((a = e.video) === null || a === void 0) &&
            a.videoBytes
              ? (e.video = { uri: e.video.uri, mimeType: e.video.mimeType })
              : !(
                  (c =
                    (s = e.source) === null || s === void 0
                      ? void 0
                      : s.video) === null || c === void 0
                ) &&
                c.uri &&
                !(
                  (r =
                    (i = e.source) === null || i === void 0
                      ? void 0
                      : i.video) === null || r === void 0
                ) &&
                r.videoBytes &&
                (e.source.video = {
                  uri: e.source.video.uri,
                  mimeType: e.source.video.mimeType,
                })),
          await this.generateVideosInternal(e)
        );
      }));
  }
  maybeMoveToResponseJsonSchem(t) {
    t.config &&
      t.config.responseSchema &&
      (t.config.responseJsonSchema ||
        (Object.keys(t.config.responseSchema).includes("$schema") &&
          ((t.config.responseJsonSchema = t.config.responseSchema),
          delete t.config.responseSchema)));
  }
  async processParamsMaybeAddMcpUsage(t) {
    var e, n, a;
    const s = (e = t.config) === null || e === void 0 ? void 0 : e.tools;
    if (!s) return t;
    const c = await Promise.all(
        s.map(async (r) => (Hb(r) ? await r.tool() : r)),
      ),
      i = {
        model: t.model,
        contents: t.contents,
        config: Object.assign(Object.assign({}, t.config), { tools: c }),
      };
    if (
      ((i.config.tools = c), t.config && t.config.tools && lne(t.config.tools))
    ) {
      const r =
        (a =
          (n = t.config.httpOptions) === null || n === void 0
            ? void 0
            : n.headers) !== null && a !== void 0
          ? a
          : {};
      let d = Object.assign({}, r);
      (Object.keys(d).length === 0 && (d = this.apiClient.getDefaultHeaders()),
        cne(d),
        (i.config.httpOptions = Object.assign(
          Object.assign({}, t.config.httpOptions),
          { headers: d },
        )));
    }
    return i;
  }
  async initAfcToolsMap(t) {
    var e, n, a;
    const s = new Map();
    for (const c of (n =
      (e = t.config) === null || e === void 0 ? void 0 : e.tools) !== null &&
    n !== void 0
      ? n
      : [])
      if (Hb(c)) {
        const i = c,
          r = await i.tool();
        for (const d of (a = r.functionDeclarations) !== null && a !== void 0
          ? a
          : []) {
          if (!d.name)
            throw new Error("Function declaration name is required.");
          if (s.has(d.name))
            throw new Error(`Duplicate tool declaration name: ${d.name}`);
          s.set(d.name, i);
        }
      }
    return s;
  }
  async processAfcStream(t) {
    var e, n, a;
    const s =
      (a =
        (n =
          (e = t.config) === null || e === void 0
            ? void 0
            : e.automaticFunctionCalling) === null || n === void 0
          ? void 0
          : n.maximumRemoteCalls) !== null && a !== void 0
        ? a
        : fz;
    let c = !1,
      i = 0;
    const r = await this.initAfcToolsMap(t);
    return (function (d, h, b) {
      return xi(this, arguments, function* () {
        for (var I, G, f, W, V, v; i < s;) {
          c && (i++, (c = !1));
          const w = yield Mt(d.processParamsMaybeAddMcpUsage(b)),
            R = yield Mt(d.generateContentStreamInternal(w)),
            E = [],
            Y = [];
          try {
            for (
              var F = !0, y = ((G = void 0), ni(R)), X;
              (X = yield Mt(y.next())), (I = X.done), !I;
              F = !0
            ) {
              ((W = X.value), (F = !1));
              const H = W;
              if (
                (yield yield Mt(H),
                H.candidates &&
                  !((V = H.candidates[0]) === null || V === void 0) &&
                  V.content)
              ) {
                Y.push(H.candidates[0].content);
                for (const Q of (v = H.candidates[0].content.parts) !== null &&
                v !== void 0
                  ? v
                  : [])
                  if (i < s && Q.functionCall) {
                    if (!Q.functionCall.name)
                      throw new Error(
                        "Function call name was not returned by the model.",
                      );
                    if (h.has(Q.functionCall.name)) {
                      const _ = yield Mt(
                        h.get(Q.functionCall.name).callTool([Q.functionCall]),
                      );
                      E.push(..._);
                    } else
                      throw new Error(
                        `Automatic function calling was requested, but not all the tools the model used implement the CallableTool interface. Available tools: ${h.keys()}, mising tool: ${Q.functionCall.name}`,
                      );
                  }
              }
            }
          } catch (H) {
            G = { error: H };
          } finally {
            try {
              !F && !I && (f = y.return) && (yield Mt(f.call(y)));
            } finally {
              if (G) throw G.error;
            }
          }
          if (E.length > 0) {
            c = !0;
            const H = new Gf();
            ((H.candidates = [{ content: { role: "user", parts: E } }]),
              yield yield Mt(H));
            const Q = [];
            (Q.push(...Y), Q.push({ role: "user", parts: E }));
            const _ = F2(b.contents).concat(Q);
            b.contents = _;
          } else break;
        }
      });
    })(this, r, t);
  }
  async generateContentInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Iz(this.apiClient, t);
      return (
        (i = k0("{model}:generateContent", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = mz(h),
            I = new Gf();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = hz(this.apiClient, t);
      return (
        (i = k0("{model}:generateContent", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = bz(h),
            I = new Gf();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async generateContentStreamInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Iz(this.apiClient, t);
      return (
        (i = k0("{model}:streamGenerateContent?alt=sse", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient.requestStream({
          path: i,
          queryParams: r,
          body: JSON.stringify(d),
          httpMethod: "POST",
          httpOptions:
            (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
          abortSignal:
            (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
        })),
        c.then(function (b) {
          return xi(this, arguments, function* () {
            var I, G, f, W;
            try {
              for (
                var V = !0, v = ni(b), F;
                (F = yield Mt(v.next())), (I = F.done), !I;
                V = !0
              ) {
                ((W = F.value), (V = !1));
                const y = W,
                  X = mz(yield Mt(y.json()), t);
                X.sdkHttpResponse = { headers: y.headers };
                const w = new Gf();
                (Object.assign(w, X), yield yield Mt(w));
              }
            } catch (y) {
              G = { error: y };
            } finally {
              try {
                !V && !I && (f = v.return) && (yield Mt(f.call(v)));
              } finally {
                if (G) throw G.error;
              }
            }
          });
        })
      );
    } else {
      const d = hz(this.apiClient, t);
      return (
        (i = k0("{model}:streamGenerateContent?alt=sse", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient.requestStream({
          path: i,
          queryParams: r,
          body: JSON.stringify(d),
          httpMethod: "POST",
          httpOptions:
            (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
          abortSignal:
            (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
        })),
        c.then(function (b) {
          return xi(this, arguments, function* () {
            var I, G, f, W;
            try {
              for (
                var V = !0, v = ni(b), F;
                (F = yield Mt(v.next())), (I = F.done), !I;
                V = !0
              ) {
                ((W = F.value), (V = !1));
                const y = W,
                  X = bz(yield Mt(y.json()), t);
                X.sdkHttpResponse = { headers: y.headers };
                const w = new Gf();
                (Object.assign(w, X), yield yield Mt(w));
              }
            } catch (y) {
              G = { error: y };
            } finally {
              try {
                !V && !I && (f = v.return) && (yield Mt(f.call(v)));
              } finally {
                if (G) throw G.error;
              }
            }
          });
        })
      );
    }
  }
  async embedContentInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Wye(this.apiClient, t, t),
        h = HGe(t.model) ? "{model}:embedContent" : "{model}:predict";
      return (
        (i = k0(h, d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((b) =>
            b.json().then((I) => {
              const G = I;
              return ((G.sdkHttpResponse = { headers: b.headers }), G);
            }),
          )),
        c.then((b) => {
          const I = Vye(b, t),
            G = new KB();
          return (Object.assign(G, I), G);
        })
      );
    } else {
      const d = Nye(this.apiClient, t);
      return (
        (i = k0("{model}:batchEmbedContents", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = wye(h),
            I = new KB();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async generateImagesInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = Jye(this.apiClient, t);
      return (
        (i = k0("{model}:predict", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = Lye(h),
            I = new PB();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = Qye(this.apiClient, t);
      return (
        (i = k0("{model}:predict", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = _ye(h),
            I = new PB();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async editImageInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI()) {
      const i = Gye(this.apiClient, t);
      return (
        (s = k0("{model}:predict", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) =>
            r.json().then((d) => {
              const h = d;
              return ((h.sdkHttpResponse = { headers: r.headers }), h);
            }),
          )),
        a.then((r) => {
          const d = gye(r),
            h = new uGe();
          return (Object.assign(h, d), h);
        })
      );
    } else throw new Error("This method is only supported by the Vertex AI.");
  }
  async upscaleImageInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI()) {
      const i = U5e(this.apiClient, t);
      return (
        (s = k0("{model}:predict", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) =>
            r.json().then((d) => {
              const h = d;
              return ((h.sdkHttpResponse = { headers: r.headers }), h);
            }),
          )),
        a.then((r) => {
          const d = T5e(r),
            h = new hGe();
          return (Object.assign(h, d), h);
        })
      );
    } else throw new Error("This method is only supported by the Vertex AI.");
  }
  async recontextImage(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI()) {
      const i = g5e(this.apiClient, t);
      return (
        (s = k0("{model}:predict", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = Z5e(r),
            h = new IGe();
          return (Object.assign(h, d), h);
        })
      );
    } else throw new Error("This method is only supported by the Vertex AI.");
  }
  async segmentImage(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI()) {
      const i = v5e(this.apiClient, t);
      return (
        (s = k0("{model}:predict", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = X5e(r),
            h = new bGe();
          return (Object.assign(h, d), h);
        })
      );
    } else throw new Error("This method is only supported by the Vertex AI.");
  }
  async get(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = x5e(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => jQ(h))
      );
    } else {
      const d = t5e(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => MQ(h))
      );
    }
  }
  async listInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = d5e(this.apiClient, t);
      return (
        (i = k0("{models_url}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = h5e(h),
            I = new OB();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = r5e(this.apiClient, t);
      return (
        (i = k0("{models_url}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = u5e(h),
            I = new OB();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async update(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = C5e(this.apiClient, t);
      return (
        (i = k0("{model}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "PATCH",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => jQ(h))
      );
    } else {
      const d = L5e(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "PATCH",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => MQ(h))
      );
    }
  }
  async delete(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = bye(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "DELETE",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = pye(h),
            I = new DB();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = Iye(this.apiClient, t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "DELETE",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = mye(h),
            I = new DB();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async countTokens(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = dye(this.apiClient, t);
      return (
        (i = k0("{model}:countTokens", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = hye(h),
            I = new qB();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = rye(this.apiClient, t);
      return (
        (i = k0("{model}:countTokens", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = uye(h),
            I = new qB();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async computeTokens(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI()) {
      const i = nye(this.apiClient, t);
      return (
        (s = k0("{model}:computeTokens", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) =>
            r.json().then((d) => {
              const h = d;
              return ((h.sdkHttpResponse = { headers: r.headers }), h);
            }),
          )),
        a.then((r) => {
          const d = aye(r),
            h = new mGe();
          return (Object.assign(h, d), h);
        })
      );
    } else throw new Error("This method is only supported by the Vertex AI.");
  }
  async generateVideosInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = jye(this.apiClient, t);
      return (
        (i = k0("{model}:predictLongRunning", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => {
          const b = Tye(h),
            I = new u3();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = Mye(this.apiClient, t);
      return (
        (i = k0("{model}:predictLongRunning", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c.then((h) => {
          const b = Uye(h),
            I = new u3();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class _Ne extends Mr {
  constructor(t) {
    (super(), (this.apiClient = t));
  }
  async getVideosOperation(t) {
    const e = t.operation,
      n = t.config;
    if (e.name === void 0 || e.name === "")
      throw new Error("Operation name is required.");
    if (this.apiClient.isVertexAI()) {
      const a = e.name.split("/operations/")[0];
      let s;
      n && "httpOptions" in n && (s = n.httpOptions);
      const c = await this.fetchPredictVideosOperationInternal({
        operationName: e.name,
        resourceName: a,
        config: { httpOptions: s },
      });
      return e._fromAPIResponse({ apiResponse: c, _isVertexAI: !0 });
    } else {
      const a = await this.getVideosOperationInternal({
        operationName: e.name,
        config: n,
      });
      return e._fromAPIResponse({ apiResponse: a, _isVertexAI: !1 });
    }
  }
  async get(t) {
    const e = t.operation,
      n = t.config;
    if (e.name === void 0 || e.name === "")
      throw new Error("Operation name is required.");
    if (this.apiClient.isVertexAI()) {
      const a = e.name.split("/operations/")[0];
      let s;
      n && "httpOptions" in n && (s = n.httpOptions);
      const c = await this.fetchPredictVideosOperationInternal({
        operationName: e.name,
        resourceName: a,
        config: { httpOptions: s },
      });
      return e._fromAPIResponse({ apiResponse: c, _isVertexAI: !0 });
    } else {
      const a = await this.getVideosOperationInternal({
        operationName: e.name,
        config: n,
      });
      return e._fromAPIResponse({ apiResponse: a, _isVertexAI: !1 });
    }
  }
  async getVideosOperationInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = lGe(t);
      return (
        (i = k0("{operationName}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) => h.json())),
        c
      );
    } else {
      const d = sGe(t);
      return (
        (i = k0("{operationName}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) => h.json())),
        c
      );
    }
  }
  async fetchPredictVideosOperationInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI()) {
      const i = qfe(t);
      return (
        (s = k0("{resourceName}:fetchPredictOperation", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a
      );
    } else throw new Error("This method is only supported by the Vertex AI.");
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function yz(x) {
  const t = {};
  if (Z(x, ["languageCodes"]) !== void 0)
    throw new Error("languageCodes parameter is not supported in Gemini API.");
  return t;
}
function LNe(x) {
  const t = {},
    e = Z(x, ["apiKey"]);
  if ((e != null && N(t, ["apiKey"], e), Z(x, ["apiKeyConfig"]) !== void 0))
    throw new Error("apiKeyConfig parameter is not supported in Gemini API.");
  if (Z(x, ["authType"]) !== void 0)
    throw new Error("authType parameter is not supported in Gemini API.");
  if (Z(x, ["googleServiceAccountConfig"]) !== void 0)
    throw new Error(
      "googleServiceAccountConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["httpBasicAuthConfig"]) !== void 0)
    throw new Error(
      "httpBasicAuthConfig parameter is not supported in Gemini API.",
    );
  if (Z(x, ["oauthConfig"]) !== void 0)
    throw new Error("oauthConfig parameter is not supported in Gemini API.");
  if (Z(x, ["oidcConfig"]) !== void 0)
    throw new Error("oidcConfig parameter is not supported in Gemini API.");
  return t;
}
function CNe(x) {
  const t = {},
    e = Z(x, ["data"]);
  if ((e != null && N(t, ["data"], e), Z(x, ["displayName"]) !== void 0))
    throw new Error("displayName parameter is not supported in Gemini API.");
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function SNe(x) {
  const t = {},
    e = Z(x, ["parts"]);
  if (e != null) {
    let a = e;
    (Array.isArray(a) && (a = a.map((s) => ONe(s))), N(t, ["parts"], a));
  }
  const n = Z(x, ["role"]);
  return (n != null && N(t, ["role"], n), t);
}
function UNe(x, t, e) {
  const n = {},
    a = Z(t, ["expireTime"]);
  e !== void 0 && a != null && N(e, ["expireTime"], a);
  const s = Z(t, ["newSessionExpireTime"]);
  e !== void 0 && s != null && N(e, ["newSessionExpireTime"], s);
  const c = Z(t, ["uses"]);
  e !== void 0 && c != null && N(e, ["uses"], c);
  const i = Z(t, ["liveConnectConstraints"]);
  e !== void 0 && i != null && N(e, ["bidiGenerateContentSetup"], PNe(x, i));
  const r = Z(t, ["lockAdditionalFields"]);
  return (e !== void 0 && r != null && N(e, ["fieldMask"], r), n);
}
function TNe(x, t) {
  const e = {},
    n = Z(t, ["config"]);
  return (n != null && N(e, ["config"], UNe(x, n, e)), e);
}
function MNe(x) {
  const t = {};
  if (Z(x, ["displayName"]) !== void 0)
    throw new Error("displayName parameter is not supported in Gemini API.");
  const e = Z(x, ["fileUri"]);
  e != null && N(t, ["fileUri"], e);
  const n = Z(x, ["mimeType"]);
  return (n != null && N(t, ["mimeType"], n), t);
}
function jNe(x) {
  const t = {},
    e = Z(x, ["id"]);
  e != null && N(t, ["id"], e);
  const n = Z(x, ["args"]);
  n != null && N(t, ["args"], n);
  const a = Z(x, ["name"]);
  if ((a != null && N(t, ["name"], a), Z(x, ["partialArgs"]) !== void 0))
    throw new Error("partialArgs parameter is not supported in Gemini API.");
  if (Z(x, ["willContinue"]) !== void 0)
    throw new Error("willContinue parameter is not supported in Gemini API.");
  return t;
}
function BNe(x) {
  const t = {},
    e = Z(x, ["authConfig"]);
  e != null && N(t, ["authConfig"], LNe(e));
  const n = Z(x, ["enableWidget"]);
  return (n != null && N(t, ["enableWidget"], n), t);
}
function zNe(x) {
  const t = {},
    e = Z(x, ["searchTypes"]);
  if (
    (e != null && N(t, ["searchTypes"], e),
    Z(x, ["blockingConfidence"]) !== void 0)
  )
    throw new Error(
      "blockingConfidence parameter is not supported in Gemini API.",
    );
  if (Z(x, ["excludeDomains"]) !== void 0)
    throw new Error("excludeDomains parameter is not supported in Gemini API.");
  const n = Z(x, ["timeRangeFilter"]);
  return (n != null && N(t, ["timeRangeFilter"], n), t);
}
function KNe(x, t) {
  const e = {},
    n = Z(x, ["generationConfig"]);
  t !== void 0 && n != null && N(t, ["setup", "generationConfig"], n);
  const a = Z(x, ["responseModalities"]);
  t !== void 0 &&
    a != null &&
    N(t, ["setup", "generationConfig", "responseModalities"], a);
  const s = Z(x, ["temperature"]);
  t !== void 0 &&
    s != null &&
    N(t, ["setup", "generationConfig", "temperature"], s);
  const c = Z(x, ["topP"]);
  t !== void 0 && c != null && N(t, ["setup", "generationConfig", "topP"], c);
  const i = Z(x, ["topK"]);
  t !== void 0 && i != null && N(t, ["setup", "generationConfig", "topK"], i);
  const r = Z(x, ["maxOutputTokens"]);
  t !== void 0 &&
    r != null &&
    N(t, ["setup", "generationConfig", "maxOutputTokens"], r);
  const d = Z(x, ["mediaResolution"]);
  t !== void 0 &&
    d != null &&
    N(t, ["setup", "generationConfig", "mediaResolution"], d);
  const h = Z(x, ["seed"]);
  t !== void 0 && h != null && N(t, ["setup", "generationConfig", "seed"], h);
  const b = Z(x, ["speechConfig"]);
  t !== void 0 &&
    b != null &&
    N(t, ["setup", "generationConfig", "speechConfig"], T8(b));
  const I = Z(x, ["thinkingConfig"]);
  t !== void 0 &&
    I != null &&
    N(t, ["setup", "generationConfig", "thinkingConfig"], I);
  const G = Z(x, ["enableAffectiveDialog"]);
  t !== void 0 &&
    G != null &&
    N(t, ["setup", "generationConfig", "enableAffectiveDialog"], G);
  const f = Z(x, ["systemInstruction"]);
  t !== void 0 && f != null && N(t, ["setup", "systemInstruction"], SNe(Vs(f)));
  const W = Z(x, ["tools"]);
  if (t !== void 0 && W != null) {
    let R = Tm(W);
    (Array.isArray(R) && (R = R.map((E) => qNe(Um(E)))),
      N(t, ["setup", "tools"], R));
  }
  const V = Z(x, ["sessionResumption"]);
  t !== void 0 && V != null && N(t, ["setup", "sessionResumption"], DNe(V));
  const v = Z(x, ["inputAudioTranscription"]);
  t !== void 0 &&
    v != null &&
    N(t, ["setup", "inputAudioTranscription"], yz(v));
  const F = Z(x, ["outputAudioTranscription"]);
  t !== void 0 &&
    F != null &&
    N(t, ["setup", "outputAudioTranscription"], yz(F));
  const y = Z(x, ["realtimeInputConfig"]);
  t !== void 0 && y != null && N(t, ["setup", "realtimeInputConfig"], y);
  const X = Z(x, ["contextWindowCompression"]);
  t !== void 0 && X != null && N(t, ["setup", "contextWindowCompression"], X);
  const w = Z(x, ["proactivity"]);
  if (
    (t !== void 0 && w != null && N(t, ["setup", "proactivity"], w),
    Z(x, ["explicitVadSignal"]) !== void 0)
  )
    throw new Error(
      "explicitVadSignal parameter is not supported in Gemini API.",
    );
  return e;
}
function PNe(x, t) {
  const e = {},
    n = Z(t, ["model"]);
  n != null && N(e, ["setup", "model"], tn(x, n));
  const a = Z(t, ["config"]);
  return (a != null && N(e, ["config"], KNe(a, e)), e);
}
function ONe(x) {
  const t = {},
    e = Z(x, ["mediaResolution"]);
  e != null && N(t, ["mediaResolution"], e);
  const n = Z(x, ["codeExecutionResult"]);
  n != null && N(t, ["codeExecutionResult"], n);
  const a = Z(x, ["executableCode"]);
  a != null && N(t, ["executableCode"], a);
  const s = Z(x, ["fileData"]);
  s != null && N(t, ["fileData"], MNe(s));
  const c = Z(x, ["functionCall"]);
  c != null && N(t, ["functionCall"], jNe(c));
  const i = Z(x, ["functionResponse"]);
  i != null && N(t, ["functionResponse"], i);
  const r = Z(x, ["inlineData"]);
  r != null && N(t, ["inlineData"], CNe(r));
  const d = Z(x, ["text"]);
  d != null && N(t, ["text"], d);
  const h = Z(x, ["thought"]);
  h != null && N(t, ["thought"], h);
  const b = Z(x, ["thoughtSignature"]);
  b != null && N(t, ["thoughtSignature"], b);
  const I = Z(x, ["videoMetadata"]);
  I != null && N(t, ["videoMetadata"], I);
  const G = Z(x, ["toolCall"]);
  G != null && N(t, ["toolCall"], G);
  const f = Z(x, ["toolResponse"]);
  f != null && N(t, ["toolResponse"], f);
  const W = Z(x, ["partMetadata"]);
  return (W != null && N(t, ["partMetadata"], W), t);
}
function DNe(x) {
  const t = {},
    e = Z(x, ["handle"]);
  if ((e != null && N(t, ["handle"], e), Z(x, ["transparent"]) !== void 0))
    throw new Error("transparent parameter is not supported in Gemini API.");
  return t;
}
function qNe(x) {
  const t = {};
  if (Z(x, ["retrieval"]) !== void 0)
    throw new Error("retrieval parameter is not supported in Gemini API.");
  const e = Z(x, ["computerUse"]);
  e != null && N(t, ["computerUse"], e);
  const n = Z(x, ["fileSearch"]);
  n != null && N(t, ["fileSearch"], n);
  const a = Z(x, ["googleSearch"]);
  a != null && N(t, ["googleSearch"], zNe(a));
  const s = Z(x, ["googleMaps"]);
  s != null && N(t, ["googleMaps"], BNe(s));
  const c = Z(x, ["codeExecution"]);
  if (
    (c != null && N(t, ["codeExecution"], c),
    Z(x, ["enterpriseWebSearch"]) !== void 0)
  )
    throw new Error(
      "enterpriseWebSearch parameter is not supported in Gemini API.",
    );
  const i = Z(x, ["functionDeclarations"]);
  if (i != null) {
    let b = i;
    (Array.isArray(b) && (b = b.map((I) => I)),
      N(t, ["functionDeclarations"], b));
  }
  const r = Z(x, ["googleSearchRetrieval"]);
  if (
    (r != null && N(t, ["googleSearchRetrieval"], r),
    Z(x, ["parallelAiSearch"]) !== void 0)
  )
    throw new Error(
      "parallelAiSearch parameter is not supported in Gemini API.",
    );
  const d = Z(x, ["urlContext"]);
  d != null && N(t, ["urlContext"], d);
  const h = Z(x, ["mcpServers"]);
  if (h != null) {
    let b = h;
    (Array.isArray(b) && (b = b.map((I) => I)), N(t, ["mcpServers"], b));
  }
  return t;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function $Ne(x) {
  const t = [];
  for (const e in x)
    if (Object.prototype.hasOwnProperty.call(x, e)) {
      const n = x[e];
      if (typeof n == "object" && n != null && Object.keys(n).length > 0) {
        const a = Object.keys(n).map((s) => `${e}.${s}`);
        t.push(...a);
      } else t.push(e);
    }
  return t.join(",");
}
function eWe(x, t) {
  let e = null;
  const n = x.bidiGenerateContentSetup;
  if (typeof n == "object" && n !== null && "setup" in n) {
    const s = n.setup;
    typeof s == "object" && s !== null
      ? ((x.bidiGenerateContentSetup = s), (e = s))
      : delete x.bidiGenerateContentSetup;
  } else n !== void 0 && delete x.bidiGenerateContentSetup;
  const a = x.fieldMask;
  if (e) {
    const s = $Ne(e);
    if (
      Array.isArray(t?.lockAdditionalFields) &&
      t?.lockAdditionalFields.length === 0
    )
      s ? (x.fieldMask = s) : delete x.fieldMask;
    else if (
      t?.lockAdditionalFields &&
      t.lockAdditionalFields.length > 0 &&
      a !== null &&
      Array.isArray(a) &&
      a.length > 0
    ) {
      const c = [
        "temperature",
        "topK",
        "topP",
        "maxOutputTokens",
        "responseModalities",
        "seed",
        "speechConfig",
      ];
      let i = [];
      a.length > 0 &&
        (i = a.map((d) => (c.includes(d) ? `generationConfig.${d}` : d)));
      const r = [];
      (s && r.push(s),
        i.length > 0 && r.push(...i),
        r.length > 0 ? (x.fieldMask = r.join(",")) : delete x.fieldMask);
    } else delete x.fieldMask;
  } else
    a !== null && Array.isArray(a) && a.length > 0
      ? (x.fieldMask = a.join(","))
      : delete x.fieldMask;
  return x;
}
class tWe extends Mr {
  constructor(t) {
    (super(), (this.apiClient = t));
  }
  async create(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "The client.tokens.create method is only supported by the Gemini Developer API.",
      );
    {
      const i = TNe(this.apiClient, t);
      ((s = k0("auth_tokens", i._url)),
        (c = i._query),
        delete i.config,
        delete i._url,
        delete i._query);
      const r = eWe(i, t.config);
      return (
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(r),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((d) => d.json())),
        a.then((d) => d)
      );
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function xWe(x, t) {
  const e = {},
    n = Z(x, ["force"]);
  return (t !== void 0 && n != null && N(t, ["_query", "force"], n), e);
}
function nWe(x) {
  const t = {},
    e = Z(x, ["name"]);
  e != null && N(t, ["_url", "name"], e);
  const n = Z(x, ["config"]);
  return (n != null && xWe(n, t), t);
}
function aWe(x) {
  const t = {},
    e = Z(x, ["name"]);
  return (e != null && N(t, ["_url", "name"], e), t);
}
function sWe(x, t) {
  const e = {},
    n = Z(x, ["pageSize"]);
  t !== void 0 && n != null && N(t, ["_query", "pageSize"], n);
  const a = Z(x, ["pageToken"]);
  return (t !== void 0 && a != null && N(t, ["_query", "pageToken"], a), e);
}
function lWe(x) {
  const t = {},
    e = Z(x, ["parent"]);
  e != null && N(t, ["_url", "parent"], e);
  const n = Z(x, ["config"]);
  return (n != null && sWe(n, t), t);
}
function cWe(x) {
  const t = {},
    e = Z(x, ["sdkHttpResponse"]);
  e != null && N(t, ["sdkHttpResponse"], e);
  const n = Z(x, ["nextPageToken"]);
  n != null && N(t, ["nextPageToken"], n);
  const a = Z(x, ["documents"]);
  if (a != null) {
    let s = a;
    (Array.isArray(s) && (s = s.map((c) => c)), N(t, ["documents"], s));
  }
  return t;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class iWe extends Mr {
  constructor(t) {
    (super(),
      (this.apiClient = t),
      (this.list = async (e) =>
        new Th(
          Jr.PAGED_ITEM_DOCUMENTS,
          (n) => this.listInternal({ parent: e.parent, config: n.config }),
          await this.listInternal(e),
          e,
        )));
  }
  async get(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = aWe(t);
      return (
        (s = k0("{name}", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => r)
      );
    }
  }
  async delete(t) {
    var e, n;
    let a = "",
      s = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const c = nWe(t);
      ((a = k0("{name}", c._url)),
        (s = c._query),
        delete c._url,
        delete c._query,
        await this.apiClient.request({
          path: a,
          queryParams: s,
          body: JSON.stringify(c),
          httpMethod: "DELETE",
          httpOptions:
            (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
          abortSignal:
            (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
        }));
    }
  }
  async listInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = lWe(t);
      return (
        (s = k0("{parent}/documents", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = cWe(r),
            h = new pGe();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class oWe extends Mr {
  constructor(t, e = new iWe(t)) {
    (super(),
      (this.apiClient = t),
      (this.documents = e),
      (this.list = async (n = {}) =>
        new Th(
          Jr.PAGED_ITEM_FILE_SEARCH_STORES,
          (a) => this.listInternal(a),
          await this.listInternal(n),
          n,
        )));
  }
  async uploadToFileSearchStore(t) {
    if (this.apiClient.isVertexAI())
      throw new Error(
        "Vertex AI does not support uploading files to a file search store.",
      );
    return this.apiClient.uploadFileToFileSearchStore(
      t.fileSearchStoreName,
      t.file,
      t.config,
    );
  }
  async create(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = O5e(t);
      return (
        (s = k0("fileSearchStores", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => r)
      );
    }
  }
  async get(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = $5e(t);
      return (
        (s = k0("{name}", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => r)
      );
    }
  }
  async delete(t) {
    var e, n;
    let a = "",
      s = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const c = q5e(t);
      ((a = k0("{name}", c._url)),
        (s = c._query),
        delete c._url,
        delete c._query,
        await this.apiClient.request({
          path: a,
          queryParams: s,
          body: JSON.stringify(c),
          httpMethod: "DELETE",
          httpOptions:
            (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
          abortSignal:
            (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
        }));
    }
  }
  async listInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = sNe(t);
      return (
        (s = k0("fileSearchStores", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = lNe(r),
            h = new fGe();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
  async uploadToFileSearchStoreInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = cNe(t);
      return (
        (s = k0(
          "upload/v1beta/{file_search_store_name}:uploadToFileSearchStore",
          i._url,
        )),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = iNe(r),
            h = new GGe();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
  async importFile(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = xNe(t);
      return (
        (s = k0("{file_search_store_name}:importFile", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) => r.json())),
        a.then((r) => {
          const d = tNe(r),
            h = new _8();
          return (Object.assign(h, d), h);
        })
      );
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ let ine = function () {
  const { crypto: x } = globalThis;
  if (x?.randomUUID) return ((ine = x.randomUUID.bind(x)), x.randomUUID());
  const t = new Uint8Array(1),
    e = x ? () => x.getRandomValues(t)[0] : () => (Math.random() * 255) & 255;
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (n) =>
    (+n ^ (e() & (15 >> (+n / 4)))).toString(16),
  );
};
const rWe = () => ine();
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function zQ(x) {
  return (
    typeof x == "object" &&
    x !== null &&
    (("name" in x && x.name === "AbortError") ||
      ("message" in x &&
        String(x.message).includes("FetchRequestCanceledException")))
  );
}
const KQ = (x) => {
  if (x instanceof Error) return x;
  if (typeof x == "object" && x !== null) {
    try {
      if (Object.prototype.toString.call(x) === "[object Error]") {
        const t = new Error(x.message, x.cause ? { cause: x.cause } : {});
        return (
          x.stack && (t.stack = x.stack),
          x.cause && !t.cause && (t.cause = x.cause),
          x.name && (t.name = x.name),
          t
        );
      }
    } catch {}
    try {
      return new Error(JSON.stringify(x));
    } catch {}
  }
  return new Error(x);
};
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class Zc extends Error {}
class kl extends Zc {
  constructor(t, e, n, a) {
    (super(`${kl.makeMessage(t, e, n)}`),
      (this.status = t),
      (this.headers = a),
      (this.error = e));
  }
  static makeMessage(t, e, n) {
    const a = e?.message
      ? typeof e.message == "string"
        ? e.message
        : JSON.stringify(e.message)
      : e
        ? JSON.stringify(e)
        : n;
    return t && a
      ? `${t} ${a}`
      : t
        ? `${t} status code (no body)`
        : a || "(no status code or body)";
  }
  static generate(t, e, n, a) {
    if (!t || !a) return new MF({ message: n, cause: KQ(e) });
    const s = e;
    return t === 400
      ? new rne(t, s, n, a)
      : t === 401
        ? new dne(t, s, n, a)
        : t === 403
          ? new une(t, s, n, a)
          : t === 404
            ? new hne(t, s, n, a)
            : t === 409
              ? new Ine(t, s, n, a)
              : t === 422
                ? new bne(t, s, n, a)
                : t === 429
                  ? new mne(t, s, n, a)
                  : t >= 500
                    ? new pne(t, s, n, a)
                    : new kl(t, s, n, a);
  }
}
class PQ extends kl {
  constructor({ message: t } = {}) {
    super(void 0, void 0, t || "Request was aborted.", void 0);
  }
}
class MF extends kl {
  constructor({ message: t, cause: e }) {
    (super(void 0, void 0, t || "Connection error.", void 0),
      e && (this.cause = e));
  }
}
class one extends MF {
  constructor({ message: t } = {}) {
    super({ message: t ?? "Request timed out." });
  }
}
class rne extends kl {}
class dne extends kl {}
class une extends kl {}
class hne extends kl {}
class Ine extends kl {}
class bne extends kl {}
class mne extends kl {}
class pne extends kl {}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const dWe = /^[a-z][a-z0-9+.-]*:/i,
  uWe = (x) => dWe.test(x);
let OQ = (x) => ((OQ = Array.isArray), OQ(x));
const hWe = OQ;
let IWe = hWe;
const Nz = IWe;
function Wz(x) {
  if (!x) return !0;
  for (const t in x) return !1;
  return !0;
}
function bWe(x, t) {
  return Object.prototype.hasOwnProperty.call(x, t);
}
const mWe = (x, t) => {
    if (typeof t != "number" || !Number.isInteger(t))
      throw new Zc(`${x} must be an integer`);
    if (t < 0) throw new Zc(`${x} must be a positive integer`);
    return t;
  },
  pWe = (x) => {
    try {
      return JSON.parse(x);
    } catch {
      return;
    }
  };
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const fWe = (x) => new Promise((t) => setTimeout(t, x));
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function GWe() {
  if (typeof fetch < "u") return fetch;
  throw new Error(
    "`fetch` is not defined as a global; Either pass `fetch` to the client, `new GeminiNextGenAPIClient({ fetch })` or polyfill the global, `globalThis.fetch = fetch`",
  );
}
function fne(...x) {
  const t = globalThis.ReadableStream;
  if (typeof t > "u")
    throw new Error(
      "`ReadableStream` is not defined as a global; You will need to polyfill it, `globalThis.ReadableStream = ReadableStream`",
    );
  return new t(...x);
}
function gWe(x) {
  let t =
    Symbol.asyncIterator in x
      ? x[Symbol.asyncIterator]()
      : x[Symbol.iterator]();
  return fne({
    start() {},
    async pull(e) {
      const { done: n, value: a } = await t.next();
      n ? e.close() : e.enqueue(a);
    },
    async cancel() {
      var e;
      await ((e = t.return) === null || e === void 0 ? void 0 : e.call(t));
    },
  });
}
function Gne(x) {
  if (x[Symbol.asyncIterator]) return x;
  const t = x.getReader();
  return {
    async next() {
      try {
        const e = await t.read();
        return (e?.done && t.releaseLock(), e);
      } catch (e) {
        throw (t.releaseLock(), e);
      }
    },
    async return() {
      const e = t.cancel();
      return (t.releaseLock(), await e, { done: !0, value: void 0 });
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  };
}
async function ZWe(x) {
  var t, e;
  if (x === null || typeof x != "object") return;
  if (x[Symbol.asyncIterator]) {
    await ((e = (t = x[Symbol.asyncIterator]()).return) === null || e === void 0
      ? void 0
      : e.call(t));
    return;
  }
  const n = x.getReader(),
    a = n.cancel();
  (n.releaseLock(), await a);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const yWe = ({ headers: x, body: t }) => ({
  bodyHeaders: { "content-type": "application/json" },
  body: JSON.stringify(t),
});
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function NWe(x) {
  return Object.entries(x)
    .filter(([t, e]) => typeof e < "u")
    .map(([t, e]) => {
      if (typeof e == "string" || typeof e == "number" || typeof e == "boolean")
        return `${encodeURIComponent(t)}=${encodeURIComponent(e)}`;
      if (e === null) return `${encodeURIComponent(t)}=`;
      throw new Zc(
        `Cannot stringify type ${typeof e}; Expected string, number, boolean, or null. If you need to pass nested query parameters, you can manually encode them, e.g. { query: { 'foo[key1]': value1, 'foo[key2]': value2 } }, and please open a GitHub issue requesting better support for your use case.`,
      );
    })
    .join("&");
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const WWe = "0.0.1";
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const gne = () => {
  var x;
  if (typeof File > "u") {
    const { process: t } = globalThis,
      e =
        typeof ((x = t?.versions) === null || x === void 0 ? void 0 : x.node) ==
          "string" && parseInt(t.versions.node.split(".")) < 20;
    throw new Error(
      "`File` is not defined as a global, which is required for file uploads." +
        (e
          ? " Update to Node 20 LTS or newer, or set `globalThis.File` to `import('node:buffer').File`."
          : ""),
    );
  }
};
function jk(x, t, e) {
  return (gne(), new File(x, t ?? "unknown_file", e));
}
function wWe(x) {
  return (
    (
      (typeof x == "object" &&
        x !== null &&
        (("name" in x && x.name && String(x.name)) ||
          ("url" in x && x.url && String(x.url)) ||
          ("filename" in x && x.filename && String(x.filename)) ||
          ("path" in x && x.path && String(x.path)))) ||
      ""
    )
      .split(/[\\/]/)
      .pop() || void 0
  );
}
const VWe = (x) =>
  x != null &&
  typeof x == "object" &&
  typeof x[Symbol.asyncIterator] == "function";
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const Zne = (x) =>
    x != null &&
    typeof x == "object" &&
    typeof x.size == "number" &&
    typeof x.type == "string" &&
    typeof x.text == "function" &&
    typeof x.slice == "function" &&
    typeof x.arrayBuffer == "function",
  RWe = (x) =>
    x != null &&
    typeof x == "object" &&
    typeof x.name == "string" &&
    typeof x.lastModified == "number" &&
    Zne(x),
  vWe = (x) =>
    x != null &&
    typeof x == "object" &&
    typeof x.url == "string" &&
    typeof x.blob == "function";
async function XWe(x, t, e) {
  if ((gne(), (x = await x), RWe(x)))
    return x instanceof File ? x : jk([await x.arrayBuffer()], x.name);
  if (vWe(x)) {
    const a = await x.blob();
    return (
      t || (t = new URL(x.url).pathname.split(/[\\/]/).pop()),
      jk(await DQ(a), t, e)
    );
  }
  const n = await DQ(x);
  if ((t || (t = wWe(x)), !e?.type)) {
    const a = n.find((s) => typeof s == "object" && "type" in s && s.type);
    typeof a == "string" &&
      (e = Object.assign(Object.assign({}, e), { type: a }));
  }
  return jk(n, t, e);
}
async function DQ(x) {
  var t, e, n, a, s;
  let c = [];
  if (typeof x == "string" || ArrayBuffer.isView(x) || x instanceof ArrayBuffer)
    c.push(x);
  else if (Zne(x)) c.push(x instanceof Blob ? x : await x.arrayBuffer());
  else if (VWe(x))
    try {
      for (
        var i = !0, r = ni(x), d;
        (d = await r.next()), (t = d.done), !t;
        i = !0
      ) {
        ((a = d.value), (i = !1));
        const h = a;
        c.push(...(await DQ(h)));
      }
    } catch (h) {
      e = { error: h };
    } finally {
      try {
        !i && !t && (n = r.return) && (await n.call(r));
      } finally {
        if (e) throw e.error;
      }
    }
  else {
    const h = (s = x?.constructor) === null || s === void 0 ? void 0 : s.name;
    throw new Error(
      `Unexpected data type: ${typeof x}${h ? `; constructor: ${h}` : ""}${FWe(x)}`,
    );
  }
  return c;
}
function FWe(x) {
  return typeof x != "object" || x === null
    ? ""
    : `; props: [${Object.getOwnPropertyNames(x)
        .map((e) => `"${e}"`)
        .join(", ")}]`;
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class yne {
  constructor(t) {
    this._client = t;
  }
}
yne._key = [];
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function Nne(x) {
  return x.replace(/[^A-Za-z0-9\-._~!$&'()*+,;=:@]+/g, encodeURIComponent);
}
const wz = Object.freeze(Object.create(null)),
  EWe = (x = Nne) =>
    function (e, ...n) {
      if (e.length === 1) return e[0];
      let a = !1;
      const s = [],
        c = e.reduce((h, b, I) => {
          var G, f, W;
          /[?#]/.test(b) && (a = !0);
          const V = n[I];
          let v = (a ? encodeURIComponent : x)("" + V);
          return (
            I !== n.length &&
              (V == null ||
                (typeof V == "object" &&
                  V.toString ===
                    ((W = Object.getPrototypeOf(
                      (f = Object.getPrototypeOf(
                        (G = V.hasOwnProperty) !== null && G !== void 0
                          ? G
                          : wz,
                      )) !== null && f !== void 0
                        ? f
                        : wz,
                    )) === null || W === void 0
                      ? void 0
                      : W.toString))) &&
              ((v = V + ""),
              s.push({
                start: h.length + b.length,
                length: v.length,
                error: `Value of type ${Object.prototype.toString.call(V).slice(8, -1)} is not a valid path parameter`,
              })),
            h + b + (I === n.length ? "" : v)
          );
        }, ""),
        i = c.split(/[?#]/, 1)[0],
        r = /(^|\/)(?:\.|%2e){1,2}(?=\/|$)/gi;
      let d;
      for (; (d = r.exec(i)) !== null;) {
        const h = d[0].startsWith("/"),
          b = h ? 1 : 0,
          I = h ? d[0].slice(1) : d[0];
        s.push({
          start: d.index + b,
          length: I.length,
          error: `Value "${I}" can't be safely passed as a path parameter`,
        });
      }
      if ((s.sort((h, b) => h.start - b.start), s.length > 0)) {
        let h = 0;
        const b = s.reduce((I, G) => {
          const f = " ".repeat(G.start - h),
            W = "^".repeat(G.length);
          return ((h = G.start + G.length), I + f + W);
        }, "");
        throw new Zc(`Path parameters result in path with invalid segments:
${s.map((I) => I.error).join(`
`)}
${c}
${b}`);
      }
      return c;
    },
  d5 = EWe(Nne);
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class Wne extends yne {
  create(t, e) {
    var n;
    const { api_version: a = this._client.apiVersion } = t,
      s = I3(t, ["api_version"]);
    if ("model" in s && "agent_config" in s)
      throw new Zc(
        "Invalid request: specified `model` and `agent_config`. If specifying `model`, use `generation_config`.",
      );
    if ("agent" in s && "generation_config" in s)
      throw new Zc(
        "Invalid request: specified `agent` and `generation_config`. If specifying `agent`, use `agent_config`.",
      );
    return this._client.post(
      d5`/${a}/interactions`,
      Object.assign(Object.assign({ body: s }, e), {
        stream: (n = t.stream) !== null && n !== void 0 ? n : !1,
      }),
    );
  }
  delete(t, e = {}, n) {
    const { api_version: a = this._client.apiVersion } = e ?? {};
    return this._client.delete(d5`/${a}/interactions/${t}`, n);
  }
  cancel(t, e = {}, n) {
    const { api_version: a = this._client.apiVersion } = e ?? {};
    return this._client.post(d5`/${a}/interactions/${t}/cancel`, n);
  }
  get(t, e = {}, n) {
    var a;
    const s = e ?? {},
      { api_version: c = this._client.apiVersion } = s,
      i = I3(s, ["api_version"]);
    return this._client.get(
      d5`/${c}/interactions/${t}`,
      Object.assign(Object.assign({ query: i }, n), {
        stream: (a = e?.stream) !== null && a !== void 0 ? a : !1,
      }),
    );
  }
}
Wne._key = Object.freeze(["interactions"]);
class wne extends Wne {}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function YWe(x) {
  let t = 0;
  for (const a of x) t += a.length;
  const e = new Uint8Array(t);
  let n = 0;
  for (const a of x) (e.set(a, n), (n += a.length));
  return e;
}
let u5;
function j8(x) {
  let t;
  return (u5 ?? ((t = new globalThis.TextEncoder()), (u5 = t.encode.bind(t))))(
    x,
  );
}
let h5;
function Vz(x) {
  let t;
  return (h5 ?? ((t = new globalThis.TextDecoder()), (h5 = t.decode.bind(t))))(
    x,
  );
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class jF {
  constructor() {
    ((this.buffer = new Uint8Array()),
      (this.carriageReturnIndex = null),
      (this.searchIndex = 0));
  }
  decode(t) {
    var e;
    if (t == null) return [];
    const n =
      t instanceof ArrayBuffer
        ? new Uint8Array(t)
        : typeof t == "string"
          ? j8(t)
          : t;
    this.buffer = YWe([this.buffer, n]);
    const a = [];
    let s;
    for (
      ;
      (s = kWe(
        this.buffer,
        (e = this.carriageReturnIndex) !== null && e !== void 0
          ? e
          : this.searchIndex,
      )) != null;
    ) {
      if (s.carriage && this.carriageReturnIndex == null) {
        this.carriageReturnIndex = s.index;
        continue;
      }
      if (
        this.carriageReturnIndex != null &&
        (s.index !== this.carriageReturnIndex + 1 || s.carriage)
      ) {
        (a.push(Vz(this.buffer.subarray(0, this.carriageReturnIndex - 1))),
          (this.buffer = this.buffer.subarray(this.carriageReturnIndex)),
          (this.carriageReturnIndex = null),
          (this.searchIndex = 0));
        continue;
      }
      const c =
          this.carriageReturnIndex !== null ? s.preceding - 1 : s.preceding,
        i = Vz(this.buffer.subarray(0, c));
      (a.push(i),
        (this.buffer = this.buffer.subarray(s.index)),
        (this.carriageReturnIndex = null),
        (this.searchIndex = 0));
    }
    return ((this.searchIndex = Math.max(0, this.buffer.length - 1)), a);
  }
  flush() {
    return this.buffer.length
      ? this.decode(`
`)
      : [];
  }
}
jF.NEWLINE_CHARS = new Set([
  `
`,
  "\r",
]);
jF.NEWLINE_REGEXP = /\r\n|[\n\r]/g;
function kWe(x, t) {
  const a = t ?? 0,
    s = x.indexOf(10, a),
    c = x.indexOf(13, a);
  if (s === -1 && c === -1) return null;
  let i;
  return (
    s !== -1 && c !== -1 ? (i = Math.min(s, c)) : (i = s !== -1 ? s : c),
    x[i] === 10
      ? { preceding: i, index: i + 1, carriage: !1 }
      : { preceding: i, index: i + 1, carriage: !0 }
  );
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const b3 = { off: 0, error: 200, warn: 300, info: 400, debug: 500 },
  Rz = (x, t, e) => {
    if (x) {
      if (bWe(b3, x)) return x;
      Nl(e).warn(
        `${t} was set to ${JSON.stringify(x)}, expected one of ${JSON.stringify(Object.keys(b3))}`,
      );
    }
  };
function tG() {}
function I5(x, t, e) {
  return !t || b3[x] > b3[e] ? tG : t[x].bind(t);
}
const AWe = { error: tG, warn: tG, info: tG, debug: tG };
let vz = new WeakMap();
function Nl(x) {
  var t;
  const e = x.logger,
    n = (t = x.logLevel) !== null && t !== void 0 ? t : "off";
  if (!e) return AWe;
  const a = vz.get(e);
  if (a && a[0] === n) return a[1];
  const s = {
    error: I5("error", e, n),
    warn: I5("warn", e, n),
    info: I5("info", e, n),
    debug: I5("debug", e, n),
  };
  return (vz.set(e, [n, s]), s);
}
const Nu = (x) => (
  x.options &&
    ((x.options = Object.assign({}, x.options)), delete x.options.headers),
  x.headers &&
    (x.headers = Object.fromEntries(
      (x.headers instanceof Headers
        ? [...x.headers]
        : Object.entries(x.headers)
      ).map(([t, e]) => [
        t,
        t.toLowerCase() === "x-goog-api-key" ||
        t.toLowerCase() === "authorization" ||
        t.toLowerCase() === "cookie" ||
        t.toLowerCase() === "set-cookie"
          ? "***"
          : e,
      ]),
    )),
  "retryOfRequestLogID" in x &&
    (x.retryOfRequestLogID && (x.retryOf = x.retryOfRequestLogID),
    delete x.retryOfRequestLogID),
  x
);
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class ub {
  constructor(t, e, n) {
    ((this.iterator = t), (this.controller = e), (this.client = n));
  }
  static fromSSEResponse(t, e, n) {
    let a = !1;
    const s = n ? Nl(n) : console;
    function c() {
      return xi(this, arguments, function* () {
        var r, d, h, b;
        if (a)
          throw new Zc(
            "Cannot iterate over a consumed stream, use `.tee()` to split the stream.",
          );
        a = !0;
        let I = !1;
        try {
          try {
            for (
              var G = !0, f = ni(HWe(t, e)), W;
              (W = yield Mt(f.next())), (r = W.done), !r;
              G = !0
            ) {
              ((b = W.value), (G = !1));
              const V = b;
              if (!I)
                if (V.data.startsWith("[DONE]")) {
                  I = !0;
                  continue;
                } else
                  try {
                    yield yield Mt(JSON.parse(V.data));
                  } catch (v) {
                    throw (
                      s.error("Could not parse message into JSON:", V.data),
                      s.error("From chunk:", V.raw),
                      v
                    );
                  }
            }
          } catch (V) {
            d = { error: V };
          } finally {
            try {
              !G && !r && (h = f.return) && (yield Mt(h.call(f)));
            } finally {
              if (d) throw d.error;
            }
          }
          I = !0;
        } catch (V) {
          if (zQ(V)) return yield Mt(void 0);
          throw V;
        } finally {
          I || e.abort();
        }
      });
    }
    return new ub(c, e, n);
  }
  static fromReadableStream(t, e, n) {
    let a = !1;
    function s() {
      return xi(this, arguments, function* () {
        var r, d, h, b;
        const I = new jF(),
          G = Gne(t);
        try {
          for (
            var f = !0, W = ni(G), V;
            (V = yield Mt(W.next())), (r = V.done), !r;
            f = !0
          ) {
            ((b = V.value), (f = !1));
            const v = b;
            for (const F of I.decode(v)) yield yield Mt(F);
          }
        } catch (v) {
          d = { error: v };
        } finally {
          try {
            !f && !r && (h = W.return) && (yield Mt(h.call(W)));
          } finally {
            if (d) throw d.error;
          }
        }
        for (const v of I.flush()) yield yield Mt(v);
      });
    }
    function c() {
      return xi(this, arguments, function* () {
        var r, d, h, b;
        if (a)
          throw new Zc(
            "Cannot iterate over a consumed stream, use `.tee()` to split the stream.",
          );
        a = !0;
        let I = !1;
        try {
          try {
            for (
              var G = !0, f = ni(s()), W;
              (W = yield Mt(f.next())), (r = W.done), !r;
              G = !0
            ) {
              ((b = W.value), (G = !1));
              const V = b;
              I || (V && (yield yield Mt(JSON.parse(V))));
            }
          } catch (V) {
            d = { error: V };
          } finally {
            try {
              !G && !r && (h = f.return) && (yield Mt(h.call(f)));
            } finally {
              if (d) throw d.error;
            }
          }
          I = !0;
        } catch (V) {
          if (zQ(V)) return yield Mt(void 0);
          throw V;
        } finally {
          I || e.abort();
        }
      });
    }
    return new ub(c, e, n);
  }
  [Symbol.asyncIterator]() {
    return this.iterator();
  }
  tee() {
    const t = [],
      e = [],
      n = this.iterator(),
      a = (s) => ({
        next: () => {
          if (s.length === 0) {
            const c = n.next();
            (t.push(c), e.push(c));
          }
          return s.shift();
        },
      });
    return [
      new ub(() => a(t), this.controller, this.client),
      new ub(() => a(e), this.controller, this.client),
    ];
  }
  toReadableStream() {
    const t = this;
    let e;
    return fne({
      async start() {
        e = t[Symbol.asyncIterator]();
      },
      async pull(n) {
        try {
          const { value: a, done: s } = await e.next();
          if (s) return n.close();
          const c = j8(
            JSON.stringify(a) +
              `
`,
          );
          n.enqueue(c);
        } catch (a) {
          n.error(a);
        }
      },
      async cancel() {
        var n;
        await ((n = e.return) === null || n === void 0 ? void 0 : n.call(e));
      },
    });
  }
}
function HWe(x, t) {
  return xi(this, arguments, function* () {
    var n, a, s, c;
    if (!x.body)
      throw (
        t.abort(),
        typeof globalThis.navigator < "u" &&
        globalThis.navigator.product === "ReactNative"
          ? new Zc(
              "The default react-native fetch implementation does not support streaming. Please use expo/fetch: https://docs.expo.dev/versions/latest/sdk/expo/#expofetch-api",
            )
          : new Zc("Attempted to iterate over a response with no body")
      );
    const i = new JWe(),
      r = new jF(),
      d = Gne(x.body);
    try {
      for (
        var h = !0, b = ni(QWe(d)), I;
        (I = yield Mt(b.next())), (n = I.done), !n;
        h = !0
      ) {
        ((c = I.value), (h = !1));
        const G = c;
        for (const f of r.decode(G)) {
          const W = i.decode(f);
          W && (yield yield Mt(W));
        }
      }
    } catch (G) {
      a = { error: G };
    } finally {
      try {
        !h && !n && (s = b.return) && (yield Mt(s.call(b)));
      } finally {
        if (a) throw a.error;
      }
    }
    for (const G of r.flush()) {
      const f = i.decode(G);
      f && (yield yield Mt(f));
    }
  });
}
function QWe(x) {
  return xi(this, arguments, function* () {
    var e, n, a, s;
    try {
      for (
        var c = !0, i = ni(x), r;
        (r = yield Mt(i.next())), (e = r.done), !e;
        c = !0
      ) {
        ((s = r.value), (c = !1));
        const d = s;
        if (d == null) continue;
        const h =
          d instanceof ArrayBuffer
            ? new Uint8Array(d)
            : typeof d == "string"
              ? j8(d)
              : d;
        yield yield Mt(h);
      }
    } catch (d) {
      n = { error: d };
    } finally {
      try {
        !c && !e && (a = i.return) && (yield Mt(a.call(i)));
      } finally {
        if (n) throw n.error;
      }
    }
  });
}
class JWe {
  constructor() {
    ((this.event = null), (this.data = []), (this.chunks = []));
  }
  decode(t) {
    if ((t.endsWith("\r") && (t = t.substring(0, t.length - 1)), !t)) {
      if (!this.event && !this.data.length) return null;
      const s = {
        event: this.event,
        data: this.data.join(`
`),
        raw: this.chunks,
      };
      return ((this.event = null), (this.data = []), (this.chunks = []), s);
    }
    if ((this.chunks.push(t), t.startsWith(":"))) return null;
    let [e, n, a] = _We(t, ":");
    return (
      a.startsWith(" ") && (a = a.substring(1)),
      e === "event" ? (this.event = a) : e === "data" && this.data.push(a),
      null
    );
  }
}
function _We(x, t) {
  const e = x.indexOf(t);
  return e !== -1
    ? [x.substring(0, e), t, x.substring(e + t.length)]
    : [x, "", ""];
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ async function LWe(x, t) {
  const {
      response: e,
      requestLogID: n,
      retryOfRequestLogID: a,
      startTime: s,
    } = t,
    c = await (async () => {
      var i;
      if (t.options.stream)
        return (
          Nl(x).debug("response", e.status, e.url, e.headers, e.body),
          t.options.__streamClass
            ? t.options.__streamClass.fromSSEResponse(e, t.controller, x)
            : ub.fromSSEResponse(e, t.controller, x)
        );
      if (e.status === 204) return null;
      if (t.options.__binaryResponse) return e;
      const r = e.headers.get("content-type"),
        d = (i = r?.split(";")[0]) === null || i === void 0 ? void 0 : i.trim();
      return d?.includes("application/json") || d?.endsWith("+json")
        ? e.headers.get("content-length") === "0"
          ? void 0
          : await e.json()
        : await e.text();
    })();
  return (
    Nl(x).debug(
      `[${n}] response parsed`,
      Nu({
        retryOfRequestLogID: a,
        url: e.url,
        status: e.status,
        body: c,
        durationMs: Date.now() - s,
      }),
    ),
    c
  );
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class B8 extends Promise {
  constructor(t, e, n = LWe) {
    (super((a) => {
      a(null);
    }),
      (this.responsePromise = e),
      (this.parseResponse = n),
      (this.client = t));
  }
  _thenUnwrap(t) {
    return new B8(this.client, this.responsePromise, async (e, n) =>
      t(await this.parseResponse(e, n), n),
    );
  }
  asResponse() {
    return this.responsePromise.then((t) => t.response);
  }
  async withResponse() {
    const [t, e] = await Promise.all([this.parse(), this.asResponse()]);
    return { data: t, response: e };
  }
  parse() {
    return (
      this.parsedPromise ||
        (this.parsedPromise = this.responsePromise.then((t) =>
          this.parseResponse(this.client, t),
        )),
      this.parsedPromise
    );
  }
  then(t, e) {
    return this.parse().then(t, e);
  }
  catch(t) {
    return this.parse().catch(t);
  }
  finally(t) {
    return this.parse().finally(t);
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const Vne = Symbol("brand.privateNullableHeaders");
function* CWe(x) {
  if (!x) return;
  if (Vne in x) {
    const { values: n, nulls: a } = x;
    yield* n.entries();
    for (const s of a) yield [s, null];
    return;
  }
  let t = !1,
    e;
  x instanceof Headers
    ? (e = x.entries())
    : Nz(x)
      ? (e = x)
      : ((t = !0), (e = Object.entries(x ?? {})));
  for (let n of e) {
    const a = n[0];
    if (typeof a != "string")
      throw new TypeError("expected header name to be a string");
    const s = Nz(n[1]) ? n[1] : [n[1]];
    let c = !1;
    for (const i of s)
      i !== void 0 && (t && !c && ((c = !0), yield [a, null]), yield [a, i]);
  }
}
const gf = (x) => {
  const t = new Headers(),
    e = new Set();
  for (const n of x) {
    const a = new Set();
    for (const [s, c] of CWe(n)) {
      const i = s.toLowerCase();
      (a.has(i) || (t.delete(s), a.add(i)),
        c === null ? (t.delete(s), e.add(i)) : (t.append(s, c), e.delete(i)));
    }
  }
  return { [Vne]: !0, values: t, nulls: e };
};
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const Bk = (x) => {
  var t, e, n, a, s, c;
  if (typeof globalThis.process < "u")
    return (n =
      (e = (t = Bfe) === null || t === void 0 ? void 0 : t[x]) === null ||
      e === void 0
        ? void 0
        : e.trim()) !== null && n !== void 0
      ? n
      : void 0;
  if (typeof globalThis.Deno < "u")
    return (c =
      (s =
        (a = globalThis.Deno.env) === null || a === void 0 ? void 0 : a.get) ===
        null || s === void 0
        ? void 0
        : s.call(a, x)) === null || c === void 0
      ? void 0
      : c.trim();
};
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ var Rne;
class BF {
  constructor(t) {
    var e,
      n,
      a,
      s,
      c,
      i,
      r,
      {
        baseURL: d = Bk("GEMINI_NEXT_GEN_API_BASE_URL"),
        apiKey: h = (e = Bk("GEMINI_API_KEY")) !== null && e !== void 0
          ? e
          : null,
        apiVersion: b = "v1beta",
      } = t,
      I = I3(t, ["baseURL", "apiKey", "apiVersion"]);
    const G = Object.assign(Object.assign({ apiKey: h, apiVersion: b }, I), {
      baseURL: d || "https://generativelanguage.googleapis.com",
    });
    ((this.baseURL = G.baseURL),
      (this.timeout =
        (n = G.timeout) !== null && n !== void 0 ? n : BF.DEFAULT_TIMEOUT),
      (this.logger = (a = G.logger) !== null && a !== void 0 ? a : console));
    const f = "warn";
    ((this.logLevel = f),
      (this.logLevel =
        (c =
          (s = Rz(G.logLevel, "ClientOptions.logLevel", this)) !== null &&
          s !== void 0
            ? s
            : Rz(
                Bk("GEMINI_NEXT_GEN_API_LOG"),
                "process.env['GEMINI_NEXT_GEN_API_LOG']",
                this,
              )) !== null && c !== void 0
          ? c
          : f),
      (this.fetchOptions = G.fetchOptions),
      (this.maxRetries = (i = G.maxRetries) !== null && i !== void 0 ? i : 2),
      (this.fetch = (r = G.fetch) !== null && r !== void 0 ? r : GWe()),
      (this.encoder = yWe),
      (this._options = G),
      (this.apiKey = h),
      (this.apiVersion = b),
      (this.clientAdapter = G.clientAdapter));
  }
  withOptions(t) {
    return new this.constructor(
      Object.assign(
        Object.assign(Object.assign({}, this._options), {
          baseURL: this.baseURL,
          maxRetries: this.maxRetries,
          timeout: this.timeout,
          logger: this.logger,
          logLevel: this.logLevel,
          fetch: this.fetch,
          fetchOptions: this.fetchOptions,
          apiKey: this.apiKey,
          apiVersion: this.apiVersion,
        }),
        t,
      ),
    );
  }
  baseURLOverridden() {
    return this.baseURL !== "https://generativelanguage.googleapis.com";
  }
  defaultQuery() {
    return this._options.defaultQuery;
  }
  validateHeaders({ values: t, nulls: e }) {
    if (
      !(t.has("authorization") || t.has("x-goog-api-key")) &&
      !(this.apiKey && t.get("x-goog-api-key")) &&
      !e.has("x-goog-api-key")
    )
      throw new Error(
        'Could not resolve authentication method. Expected the apiKey to be set. Or for the "x-goog-api-key" headers to be explicitly omitted',
      );
  }
  async authHeaders(t) {
    const e = gf([t.headers]);
    if (!(e.values.has("authorization") || e.values.has("x-goog-api-key"))) {
      if (this.apiKey) return gf([{ "x-goog-api-key": this.apiKey }]);
      if (this.clientAdapter && this.clientAdapter.isVertexAI())
        return gf([await this.clientAdapter.getAuthHeaders()]);
    }
  }
  stringifyQuery(t) {
    return NWe(t);
  }
  getUserAgent() {
    return `${this.constructor.name}/JS ${WWe}`;
  }
  defaultIdempotencyKey() {
    return `stainless-node-retry-${rWe()}`;
  }
  makeStatusError(t, e, n, a) {
    return kl.generate(t, e, n, a);
  }
  buildURL(t, e, n) {
    const a = (!this.baseURLOverridden() && n) || this.baseURL,
      s = uWe(t)
        ? new URL(t)
        : new URL(a + (a.endsWith("/") && t.startsWith("/") ? t.slice(1) : t)),
      c = this.defaultQuery(),
      i = Object.fromEntries(s.searchParams);
    return (
      (!Wz(c) || !Wz(i)) &&
        (e = Object.assign(Object.assign(Object.assign({}, i), c), e)),
      typeof e == "object" &&
        e &&
        !Array.isArray(e) &&
        (s.search = this.stringifyQuery(e)),
      s.toString()
    );
  }
  async prepareOptions(t) {
    if (
      this.clientAdapter &&
      this.clientAdapter.isVertexAI() &&
      !t.path.startsWith(`/${this.apiVersion}/projects/`)
    ) {
      const e = t.path.slice(this.apiVersion.length + 1);
      t.path = `/${this.apiVersion}/projects/${this.clientAdapter.getProject()}/locations/${this.clientAdapter.getLocation()}${e}`;
    }
  }
  async prepareRequest(t, { url: e, options: n }) {}
  get(t, e) {
    return this.methodRequest("get", t, e);
  }
  post(t, e) {
    return this.methodRequest("post", t, e);
  }
  patch(t, e) {
    return this.methodRequest("patch", t, e);
  }
  put(t, e) {
    return this.methodRequest("put", t, e);
  }
  delete(t, e) {
    return this.methodRequest("delete", t, e);
  }
  methodRequest(t, e, n) {
    return this.request(
      Promise.resolve(n).then((a) => Object.assign({ method: t, path: e }, a)),
    );
  }
  request(t, e = null) {
    return new B8(this, this.makeRequest(t, e, void 0));
  }
  async makeRequest(t, e, n) {
    var a, s, c;
    const i = await t,
      r = (a = i.maxRetries) !== null && a !== void 0 ? a : this.maxRetries;
    (e == null && (e = r), await this.prepareOptions(i));
    const {
      req: d,
      url: h,
      timeout: b,
    } = await this.buildRequest(i, { retryCount: r - e });
    await this.prepareRequest(d, { url: h, options: i });
    const I =
        "log_" +
        ((Math.random() * (1 << 24)) | 0).toString(16).padStart(6, "0"),
      G = n === void 0 ? "" : `, retryOf: ${n}`,
      f = Date.now();
    if (
      (Nl(this).debug(
        `[${I}] sending request`,
        Nu({
          retryOfRequestLogID: n,
          method: i.method,
          url: h,
          options: i,
          headers: d.headers,
        }),
      ),
      !((s = i.signal) === null || s === void 0) && s.aborted)
    )
      throw new PQ();
    const W = new AbortController(),
      V = await this.fetchWithTimeout(h, d, b, W).catch(KQ),
      v = Date.now();
    if (V instanceof globalThis.Error) {
      const y = `retrying, ${e} attempts remaining`;
      if (!((c = i.signal) === null || c === void 0) && c.aborted)
        throw new PQ();
      const X =
        zQ(V) ||
        /timed? ?out/i.test(String(V) + ("cause" in V ? String(V.cause) : ""));
      if (e)
        return (
          Nl(this).info(
            `[${I}] connection ${X ? "timed out" : "failed"} - ${y}`,
          ),
          Nl(this).debug(
            `[${I}] connection ${X ? "timed out" : "failed"} (${y})`,
            Nu({
              retryOfRequestLogID: n,
              url: h,
              durationMs: v - f,
              message: V.message,
            }),
          ),
          this.retryRequest(i, e, n ?? I)
        );
      throw (
        Nl(this).info(
          `[${I}] connection ${X ? "timed out" : "failed"} - error; no more retries left`,
        ),
        Nl(this).debug(
          `[${I}] connection ${X ? "timed out" : "failed"} (error; no more retries left)`,
          Nu({
            retryOfRequestLogID: n,
            url: h,
            durationMs: v - f,
            message: V.message,
          }),
        ),
        X ? new one() : new MF({ cause: V })
      );
    }
    const F = `[${I}${G}] ${d.method} ${h} ${V.ok ? "succeeded" : "failed"} with status ${V.status} in ${v - f}ms`;
    if (!V.ok) {
      const y = await this.shouldRetry(V);
      if (e && y) {
        const H = `retrying, ${e} attempts remaining`;
        return (
          await ZWe(V.body),
          Nl(this).info(`${F} - ${H}`),
          Nl(this).debug(
            `[${I}] response error (${H})`,
            Nu({
              retryOfRequestLogID: n,
              url: V.url,
              status: V.status,
              headers: V.headers,
              durationMs: v - f,
            }),
          ),
          this.retryRequest(i, e, n ?? I, V.headers)
        );
      }
      const X = y ? "error; no more retries left" : "error; not retryable";
      Nl(this).info(`${F} - ${X}`);
      const w = await V.text().catch((H) => KQ(H).message),
        R = pWe(w),
        E = R ? void 0 : w;
      throw (
        Nl(this).debug(
          `[${I}] response error (${X})`,
          Nu({
            retryOfRequestLogID: n,
            url: V.url,
            status: V.status,
            headers: V.headers,
            message: E,
            durationMs: Date.now() - f,
          }),
        ),
        this.makeStatusError(V.status, R, E, V.headers)
      );
    }
    return (
      Nl(this).info(F),
      Nl(this).debug(
        `[${I}] response start`,
        Nu({
          retryOfRequestLogID: n,
          url: V.url,
          status: V.status,
          headers: V.headers,
          durationMs: v - f,
        }),
      ),
      {
        response: V,
        options: i,
        controller: W,
        requestLogID: I,
        retryOfRequestLogID: n,
        startTime: f,
      }
    );
  }
  async fetchWithTimeout(t, e, n, a) {
    const s = e || {},
      { signal: c, method: i } = s,
      r = I3(s, ["signal", "method"]),
      d = this._makeAbort(a);
    c && c.addEventListener("abort", d, { once: !0 });
    const h = setTimeout(d, n),
      b =
        (globalThis.ReadableStream &&
          r.body instanceof globalThis.ReadableStream) ||
        (typeof r.body == "object" &&
          r.body !== null &&
          Symbol.asyncIterator in r.body),
      I = Object.assign(
        Object.assign(
          Object.assign({ signal: a.signal }, b ? { duplex: "half" } : {}),
          { method: "GET" },
        ),
        r,
      );
    i && (I.method = i.toUpperCase());
    try {
      return await this.fetch.call(void 0, t, I);
    } finally {
      clearTimeout(h);
    }
  }
  async shouldRetry(t) {
    const e = t.headers.get("x-should-retry");
    return e === "true"
      ? !0
      : e === "false"
        ? !1
        : t.status === 408 ||
          t.status === 409 ||
          t.status === 429 ||
          t.status >= 500;
  }
  async retryRequest(t, e, n, a) {
    var s;
    let c;
    const i = a?.get("retry-after-ms");
    if (i) {
      const d = parseFloat(i);
      Number.isNaN(d) || (c = d);
    }
    const r = a?.get("retry-after");
    if (r && !c) {
      const d = parseFloat(r);
      Number.isNaN(d) ? (c = Date.parse(r) - Date.now()) : (c = d * 1e3);
    }
    if (c === void 0) {
      const d =
        (s = t.maxRetries) !== null && s !== void 0 ? s : this.maxRetries;
      c = this.calculateDefaultRetryTimeoutMillis(e, d);
    }
    return (await fWe(c), this.makeRequest(t, e - 1, n));
  }
  calculateDefaultRetryTimeoutMillis(t, e) {
    const s = e - t,
      c = Math.min(0.5 * Math.pow(2, s), 8),
      i = 1 - Math.random() * 0.25;
    return c * i * 1e3;
  }
  async buildRequest(t, { retryCount: e = 0 } = {}) {
    var n, a, s;
    const c = Object.assign({}, t),
      { method: i, path: r, query: d, defaultBaseURL: h } = c,
      b = this.buildURL(r, d, h);
    ("timeout" in c && mWe("timeout", c.timeout),
      (c.timeout =
        (n = c.timeout) !== null && n !== void 0 ? n : this.timeout));
    const { bodyHeaders: I, body: G } = this.buildBody({ options: c }),
      f = await this.buildHeaders({
        options: t,
        method: i,
        bodyHeaders: I,
        retryCount: e,
      });
    return {
      req: Object.assign(
        Object.assign(
          Object.assign(
            Object.assign(
              Object.assign(
                { method: i, headers: f },
                c.signal && { signal: c.signal },
              ),
              globalThis.ReadableStream &&
                G instanceof globalThis.ReadableStream && { duplex: "half" },
            ),
            G && { body: G },
          ),
          (a = this.fetchOptions) !== null && a !== void 0 ? a : {},
        ),
        (s = c.fetchOptions) !== null && s !== void 0 ? s : {},
      ),
      url: b,
      timeout: c.timeout,
    };
  }
  async buildHeaders({ options: t, method: e, bodyHeaders: n, retryCount: a }) {
    let s = {};
    this.idempotencyHeader &&
      e !== "get" &&
      (t.idempotencyKey || (t.idempotencyKey = this.defaultIdempotencyKey()),
      (s[this.idempotencyHeader] = t.idempotencyKey));
    const c = await this.authHeaders(t);
    let i = gf([
      s,
      { Accept: "application/json", "User-Agent": this.getUserAgent() },
      this._options.defaultHeaders,
      n,
      t.headers,
      c,
    ]);
    return (this.validateHeaders(i), i.values);
  }
  _makeAbort(t) {
    return () => t.abort();
  }
  buildBody({ options: { body: t, headers: e } }) {
    if (!t) return { bodyHeaders: void 0, body: void 0 };
    const n = gf([e]);
    return ArrayBuffer.isView(t) ||
      t instanceof ArrayBuffer ||
      t instanceof DataView ||
      (typeof t == "string" && n.values.has("content-type")) ||
      (globalThis.Blob && t instanceof globalThis.Blob) ||
      t instanceof FormData ||
      t instanceof URLSearchParams ||
      (globalThis.ReadableStream && t instanceof globalThis.ReadableStream)
      ? { bodyHeaders: void 0, body: t }
      : typeof t == "object" &&
          (Symbol.asyncIterator in t ||
            (Symbol.iterator in t &&
              "next" in t &&
              typeof t.next == "function"))
        ? { bodyHeaders: void 0, body: gWe(t) }
        : typeof t == "object" &&
            n.values.get("content-type") === "application/x-www-form-urlencoded"
          ? {
              bodyHeaders: {
                "content-type": "application/x-www-form-urlencoded",
              },
              body: this.stringifyQuery(t),
            }
          : this.encoder({ body: t, headers: n });
  }
}
BF.DEFAULT_TIMEOUT = 6e4;
class Ys extends BF {
  constructor() {
    (super(...arguments), (this.interactions = new wne(this)));
  }
}
Rne = Ys;
Ys.GeminiNextGenAPIClient = Rne;
Ys.GeminiNextGenAPIClientError = Zc;
Ys.APIError = kl;
Ys.APIConnectionError = MF;
Ys.APIConnectionTimeoutError = one;
Ys.APIUserAbortError = PQ;
Ys.NotFoundError = hne;
Ys.ConflictError = Ine;
Ys.RateLimitError = mne;
Ys.BadRequestError = rne;
Ys.AuthenticationError = dne;
Ys.InternalServerError = pne;
Ys.PermissionDeniedError = une;
Ys.UnprocessableEntityError = bne;
Ys.toFile = XWe;
Ys.Interactions = wne;
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ function SWe(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  return (n != null && N(e, ["_url", "name"], n), e);
}
function UWe(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  return (n != null && N(e, ["_url", "name"], n), e);
}
function TWe(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  return (n != null && N(e, ["sdkHttpResponse"], n), e);
}
function MWe(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  return (n != null && N(e, ["sdkHttpResponse"], n), e);
}
function jWe(x, t, e) {
  const n = {};
  if (Z(x, ["validationDataset"]) !== void 0)
    throw new Error(
      "validationDataset parameter is not supported in Gemini API.",
    );
  const a = Z(x, ["tunedModelDisplayName"]);
  if (
    (t !== void 0 && a != null && N(t, ["displayName"], a),
    Z(x, ["description"]) !== void 0)
  )
    throw new Error("description parameter is not supported in Gemini API.");
  const s = Z(x, ["epochCount"]);
  t !== void 0 &&
    s != null &&
    N(t, ["tuningTask", "hyperparameters", "epochCount"], s);
  const c = Z(x, ["learningRateMultiplier"]);
  if (
    (c != null &&
      N(n, ["tuningTask", "hyperparameters", "learningRateMultiplier"], c),
    Z(x, ["exportLastCheckpointOnly"]) !== void 0)
  )
    throw new Error(
      "exportLastCheckpointOnly parameter is not supported in Gemini API.",
    );
  if (Z(x, ["preTunedModelCheckpointId"]) !== void 0)
    throw new Error(
      "preTunedModelCheckpointId parameter is not supported in Gemini API.",
    );
  if (Z(x, ["adapterSize"]) !== void 0)
    throw new Error("adapterSize parameter is not supported in Gemini API.");
  if (Z(x, ["tuningMode"]) !== void 0)
    throw new Error("tuningMode parameter is not supported in Gemini API.");
  if (Z(x, ["customBaseModel"]) !== void 0)
    throw new Error(
      "customBaseModel parameter is not supported in Gemini API.",
    );
  const i = Z(x, ["batchSize"]);
  t !== void 0 &&
    i != null &&
    N(t, ["tuningTask", "hyperparameters", "batchSize"], i);
  const r = Z(x, ["learningRate"]);
  if (
    (t !== void 0 &&
      r != null &&
      N(t, ["tuningTask", "hyperparameters", "learningRate"], r),
    Z(x, ["labels"]) !== void 0)
  )
    throw new Error("labels parameter is not supported in Gemini API.");
  if (Z(x, ["beta"]) !== void 0)
    throw new Error("beta parameter is not supported in Gemini API.");
  if (Z(x, ["baseTeacherModel"]) !== void 0)
    throw new Error(
      "baseTeacherModel parameter is not supported in Gemini API.",
    );
  if (Z(x, ["tunedTeacherModelSource"]) !== void 0)
    throw new Error(
      "tunedTeacherModelSource parameter is not supported in Gemini API.",
    );
  if (Z(x, ["sftLossWeightMultiplier"]) !== void 0)
    throw new Error(
      "sftLossWeightMultiplier parameter is not supported in Gemini API.",
    );
  if (Z(x, ["outputUri"]) !== void 0)
    throw new Error("outputUri parameter is not supported in Gemini API.");
  if (Z(x, ["encryptionSpec"]) !== void 0)
    throw new Error("encryptionSpec parameter is not supported in Gemini API.");
  return n;
}
function BWe(x, t, e) {
  const n = {};
  let a = Z(e, ["config", "method"]);
  if (
    (a === void 0 && (a = "SUPERVISED_FINE_TUNING"),
    a === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["validationDataset"]);
    t !== void 0 && R != null && N(t, ["supervisedTuningSpec"], zk(R));
  } else if (a === "PREFERENCE_TUNING") {
    const R = Z(x, ["validationDataset"]);
    t !== void 0 && R != null && N(t, ["preferenceOptimizationSpec"], zk(R));
  } else if (a === "DISTILLATION") {
    const R = Z(x, ["validationDataset"]);
    t !== void 0 && R != null && N(t, ["distillationSpec"], zk(R));
  }
  const s = Z(x, ["tunedModelDisplayName"]);
  t !== void 0 && s != null && N(t, ["tunedModelDisplayName"], s);
  const c = Z(x, ["description"]);
  t !== void 0 && c != null && N(t, ["description"], c);
  let i = Z(e, ["config", "method"]);
  if (
    (i === void 0 && (i = "SUPERVISED_FINE_TUNING"),
    i === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["epochCount"]);
    t !== void 0 &&
      R != null &&
      N(t, ["supervisedTuningSpec", "hyperParameters", "epochCount"], R);
  } else if (i === "PREFERENCE_TUNING") {
    const R = Z(x, ["epochCount"]);
    t !== void 0 &&
      R != null &&
      N(t, ["preferenceOptimizationSpec", "hyperParameters", "epochCount"], R);
  } else if (i === "DISTILLATION") {
    const R = Z(x, ["epochCount"]);
    t !== void 0 &&
      R != null &&
      N(t, ["distillationSpec", "hyperParameters", "epochCount"], R);
  }
  let r = Z(e, ["config", "method"]);
  if (
    (r === void 0 && (r = "SUPERVISED_FINE_TUNING"),
    r === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["learningRateMultiplier"]);
    t !== void 0 &&
      R != null &&
      N(
        t,
        ["supervisedTuningSpec", "hyperParameters", "learningRateMultiplier"],
        R,
      );
  } else if (r === "PREFERENCE_TUNING") {
    const R = Z(x, ["learningRateMultiplier"]);
    t !== void 0 &&
      R != null &&
      N(
        t,
        [
          "preferenceOptimizationSpec",
          "hyperParameters",
          "learningRateMultiplier",
        ],
        R,
      );
  } else if (r === "DISTILLATION") {
    const R = Z(x, ["learningRateMultiplier"]);
    t !== void 0 &&
      R != null &&
      N(
        t,
        ["distillationSpec", "hyperParameters", "learningRateMultiplier"],
        R,
      );
  }
  let d = Z(e, ["config", "method"]);
  if (
    (d === void 0 && (d = "SUPERVISED_FINE_TUNING"),
    d === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["exportLastCheckpointOnly"]);
    t !== void 0 &&
      R != null &&
      N(t, ["supervisedTuningSpec", "exportLastCheckpointOnly"], R);
  } else if (d === "PREFERENCE_TUNING") {
    const R = Z(x, ["exportLastCheckpointOnly"]);
    t !== void 0 &&
      R != null &&
      N(t, ["preferenceOptimizationSpec", "exportLastCheckpointOnly"], R);
  } else if (d === "DISTILLATION") {
    const R = Z(x, ["exportLastCheckpointOnly"]);
    t !== void 0 &&
      R != null &&
      N(t, ["distillationSpec", "exportLastCheckpointOnly"], R);
  }
  let h = Z(e, ["config", "method"]);
  if (
    (h === void 0 && (h = "SUPERVISED_FINE_TUNING"),
    h === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["adapterSize"]);
    t !== void 0 &&
      R != null &&
      N(t, ["supervisedTuningSpec", "hyperParameters", "adapterSize"], R);
  } else if (h === "PREFERENCE_TUNING") {
    const R = Z(x, ["adapterSize"]);
    t !== void 0 &&
      R != null &&
      N(t, ["preferenceOptimizationSpec", "hyperParameters", "adapterSize"], R);
  } else if (h === "DISTILLATION") {
    const R = Z(x, ["adapterSize"]);
    t !== void 0 &&
      R != null &&
      N(t, ["distillationSpec", "hyperParameters", "adapterSize"], R);
  }
  let b = Z(e, ["config", "method"]);
  if (
    (b === void 0 && (b = "SUPERVISED_FINE_TUNING"),
    b === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["tuningMode"]);
    t !== void 0 &&
      R != null &&
      N(t, ["supervisedTuningSpec", "tuningMode"], R);
  } else if (b === "DISTILLATION") {
    const R = Z(x, ["tuningMode"]);
    t !== void 0 && R != null && N(t, ["distillationSpec", "tuningMode"], R);
  }
  const I = Z(x, ["customBaseModel"]);
  t !== void 0 && I != null && N(t, ["customBaseModel"], I);
  let G = Z(e, ["config", "method"]);
  if (
    (G === void 0 && (G = "SUPERVISED_FINE_TUNING"),
    G === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["batchSize"]);
    t !== void 0 &&
      R != null &&
      N(t, ["supervisedTuningSpec", "hyperParameters", "batchSize"], R);
  } else if (G === "DISTILLATION") {
    const R = Z(x, ["batchSize"]);
    t !== void 0 &&
      R != null &&
      N(t, ["distillationSpec", "hyperParameters", "batchSize"], R);
  }
  let f = Z(e, ["config", "method"]);
  if (
    (f === void 0 && (f = "SUPERVISED_FINE_TUNING"),
    f === "SUPERVISED_FINE_TUNING")
  ) {
    const R = Z(x, ["learningRate"]);
    t !== void 0 &&
      R != null &&
      N(t, ["supervisedTuningSpec", "hyperParameters", "learningRate"], R);
  } else if (f === "DISTILLATION") {
    const R = Z(x, ["learningRate"]);
    t !== void 0 &&
      R != null &&
      N(t, ["distillationSpec", "hyperParameters", "learningRate"], R);
  }
  const W = Z(x, ["labels"]);
  t !== void 0 && W != null && N(t, ["labels"], W);
  const V = Z(x, ["beta"]);
  t !== void 0 &&
    V != null &&
    N(t, ["preferenceOptimizationSpec", "hyperParameters", "beta"], V);
  const v = Z(x, ["baseTeacherModel"]);
  t !== void 0 &&
    v != null &&
    N(t, ["distillationSpec", "baseTeacherModel"], v);
  const F = Z(x, ["tunedTeacherModelSource"]);
  t !== void 0 &&
    F != null &&
    N(t, ["distillationSpec", "tunedTeacherModelSource"], F);
  const y = Z(x, ["sftLossWeightMultiplier"]);
  t !== void 0 &&
    y != null &&
    N(t, ["distillationSpec", "hyperParameters", "sftLossWeightMultiplier"], y);
  const X = Z(x, ["outputUri"]);
  t !== void 0 && X != null && N(t, ["outputUri"], X);
  const w = Z(x, ["encryptionSpec"]);
  return (t !== void 0 && w != null && N(t, ["encryptionSpec"], w), n);
}
function zWe(x, t) {
  const e = {},
    n = Z(x, ["baseModel"]);
  n != null && N(e, ["baseModel"], n);
  const a = Z(x, ["preTunedModel"]);
  a != null && N(e, ["preTunedModel"], a);
  const s = Z(x, ["trainingDataset"]);
  s != null && a3e(s);
  const c = Z(x, ["config"]);
  return (c != null && jWe(c, e), e);
}
function KWe(x, t) {
  const e = {},
    n = Z(x, ["baseModel"]);
  n != null && N(e, ["baseModel"], n);
  const a = Z(x, ["preTunedModel"]);
  a != null && N(e, ["preTunedModel"], a);
  const s = Z(x, ["trainingDataset"]);
  s != null && s3e(s, e, t);
  const c = Z(x, ["config"]);
  return (c != null && BWe(c, e, t), e);
}
function PWe(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  return (n != null && N(e, ["_url", "name"], n), e);
}
function OWe(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  return (n != null && N(e, ["_url", "name"], n), e);
}
function DWe(x, t, e) {
  const n = {},
    a = Z(x, ["pageSize"]);
  t !== void 0 && a != null && N(t, ["_query", "pageSize"], a);
  const s = Z(x, ["pageToken"]);
  t !== void 0 && s != null && N(t, ["_query", "pageToken"], s);
  const c = Z(x, ["filter"]);
  return (t !== void 0 && c != null && N(t, ["_query", "filter"], c), n);
}
function qWe(x, t, e) {
  const n = {},
    a = Z(x, ["pageSize"]);
  t !== void 0 && a != null && N(t, ["_query", "pageSize"], a);
  const s = Z(x, ["pageToken"]);
  t !== void 0 && s != null && N(t, ["_query", "pageToken"], s);
  const c = Z(x, ["filter"]);
  return (t !== void 0 && c != null && N(t, ["_query", "filter"], c), n);
}
function $We(x, t) {
  const e = {},
    n = Z(x, ["config"]);
  return (n != null && DWe(n, e), e);
}
function e3e(x, t) {
  const e = {},
    n = Z(x, ["config"]);
  return (n != null && qWe(n, e), e);
}
function t3e(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["nextPageToken"]);
  a != null && N(e, ["nextPageToken"], a);
  const s = Z(x, ["tunedModels"]);
  if (s != null) {
    let c = s;
    (Array.isArray(c) && (c = c.map((i) => vne(i))), N(e, ["tuningJobs"], c));
  }
  return e;
}
function x3e(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["nextPageToken"]);
  a != null && N(e, ["nextPageToken"], a);
  const s = Z(x, ["tuningJobs"]);
  if (s != null) {
    let c = s;
    (Array.isArray(c) && (c = c.map((i) => qQ(i))), N(e, ["tuningJobs"], c));
  }
  return e;
}
function n3e(x, t) {
  const e = {},
    n = Z(x, ["name"]);
  n != null && N(e, ["model"], n);
  const a = Z(x, ["name"]);
  return (a != null && N(e, ["endpoint"], a), e);
}
function a3e(x, t) {
  const e = {};
  if (Z(x, ["gcsUri"]) !== void 0)
    throw new Error("gcsUri parameter is not supported in Gemini API.");
  if (Z(x, ["vertexDatasetResource"]) !== void 0)
    throw new Error(
      "vertexDatasetResource parameter is not supported in Gemini API.",
    );
  const n = Z(x, ["examples"]);
  if (n != null) {
    let a = n;
    (Array.isArray(a) && (a = a.map((s) => s)),
      N(e, ["examples", "examples"], a));
  }
  return e;
}
function s3e(x, t, e) {
  const n = {};
  let a = Z(e, ["config", "method"]);
  if (
    (a === void 0 && (a = "SUPERVISED_FINE_TUNING"),
    a === "SUPERVISED_FINE_TUNING")
  ) {
    const c = Z(x, ["gcsUri"]);
    t !== void 0 &&
      c != null &&
      N(t, ["supervisedTuningSpec", "trainingDatasetUri"], c);
  } else if (a === "PREFERENCE_TUNING") {
    const c = Z(x, ["gcsUri"]);
    t !== void 0 &&
      c != null &&
      N(t, ["preferenceOptimizationSpec", "trainingDatasetUri"], c);
  } else if (a === "DISTILLATION") {
    const c = Z(x, ["gcsUri"]);
    t !== void 0 &&
      c != null &&
      N(t, ["distillationSpec", "promptDatasetUri"], c);
  }
  let s = Z(e, ["config", "method"]);
  if (
    (s === void 0 && (s = "SUPERVISED_FINE_TUNING"),
    s === "SUPERVISED_FINE_TUNING")
  ) {
    const c = Z(x, ["vertexDatasetResource"]);
    t !== void 0 &&
      c != null &&
      N(t, ["supervisedTuningSpec", "trainingDatasetUri"], c);
  } else if (s === "PREFERENCE_TUNING") {
    const c = Z(x, ["vertexDatasetResource"]);
    t !== void 0 &&
      c != null &&
      N(t, ["preferenceOptimizationSpec", "trainingDatasetUri"], c);
  } else if (s === "DISTILLATION") {
    const c = Z(x, ["vertexDatasetResource"]);
    t !== void 0 &&
      c != null &&
      N(t, ["distillationSpec", "promptDatasetUri"], c);
  }
  if (Z(x, ["examples"]) !== void 0)
    throw new Error("examples parameter is not supported in Vertex AI.");
  return n;
}
function vne(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["name"]);
  a != null && N(e, ["name"], a);
  const s = Z(x, ["state"]);
  s != null && N(e, ["state"], Cxe(s));
  const c = Z(x, ["createTime"]);
  c != null && N(e, ["createTime"], c);
  const i = Z(x, ["tuningTask", "startTime"]);
  i != null && N(e, ["startTime"], i);
  const r = Z(x, ["tuningTask", "completeTime"]);
  r != null && N(e, ["endTime"], r);
  const d = Z(x, ["updateTime"]);
  d != null && N(e, ["updateTime"], d);
  const h = Z(x, ["description"]);
  h != null && N(e, ["description"], h);
  const b = Z(x, ["baseModel"]);
  b != null && N(e, ["baseModel"], b);
  const I = Z(x, ["_self"]);
  return (I != null && N(e, ["tunedModel"], n3e(I)), e);
}
function qQ(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["name"]);
  a != null && N(e, ["name"], a);
  const s = Z(x, ["state"]);
  s != null && N(e, ["state"], Cxe(s));
  const c = Z(x, ["createTime"]);
  c != null && N(e, ["createTime"], c);
  const i = Z(x, ["startTime"]);
  i != null && N(e, ["startTime"], i);
  const r = Z(x, ["endTime"]);
  r != null && N(e, ["endTime"], r);
  const d = Z(x, ["updateTime"]);
  d != null && N(e, ["updateTime"], d);
  const h = Z(x, ["error"]);
  h != null && N(e, ["error"], h);
  const b = Z(x, ["description"]);
  b != null && N(e, ["description"], b);
  const I = Z(x, ["baseModel"]);
  I != null && N(e, ["baseModel"], I);
  const G = Z(x, ["tunedModel"]);
  G != null && N(e, ["tunedModel"], G);
  const f = Z(x, ["preTunedModel"]);
  f != null && N(e, ["preTunedModel"], f);
  const W = Z(x, ["supervisedTuningSpec"]);
  W != null && N(e, ["supervisedTuningSpec"], W);
  const V = Z(x, ["preferenceOptimizationSpec"]);
  V != null && N(e, ["preferenceOptimizationSpec"], V);
  const v = Z(x, ["distillationSpec"]);
  v != null && N(e, ["distillationSpec"], v);
  const F = Z(x, ["tuningDataStats"]);
  F != null && N(e, ["tuningDataStats"], F);
  const y = Z(x, ["encryptionSpec"]);
  y != null && N(e, ["encryptionSpec"], y);
  const X = Z(x, ["partnerModelTuningSpec"]);
  X != null && N(e, ["partnerModelTuningSpec"], X);
  const w = Z(x, ["customBaseModel"]);
  w != null && N(e, ["customBaseModel"], w);
  const R = Z(x, ["evaluateDatasetRuns"]);
  if (R != null) {
    let P = R;
    (Array.isArray(P) && (P = P.map((te) => te)),
      N(e, ["evaluateDatasetRuns"], P));
  }
  const E = Z(x, ["experiment"]);
  E != null && N(e, ["experiment"], E);
  const Y = Z(x, ["fullFineTuningSpec"]);
  Y != null && N(e, ["fullFineTuningSpec"], Y);
  const H = Z(x, ["labels"]);
  H != null && N(e, ["labels"], H);
  const Q = Z(x, ["outputUri"]);
  Q != null && N(e, ["outputUri"], Q);
  const _ = Z(x, ["pipelineJob"]);
  _ != null && N(e, ["pipelineJob"], _);
  const M = Z(x, ["serviceAccount"]);
  M != null && N(e, ["serviceAccount"], M);
  const j = Z(x, ["tunedModelDisplayName"]);
  j != null && N(e, ["tunedModelDisplayName"], j);
  const B = Z(x, ["tuningJobState"]);
  B != null && N(e, ["tuningJobState"], B);
  const L = Z(x, ["veoTuningSpec"]);
  L != null && N(e, ["veoTuningSpec"], L);
  const J = Z(x, ["distillationSamplingSpec"]);
  J != null && N(e, ["distillationSamplingSpec"], J);
  const S = Z(x, ["tuningJobMetadata"]);
  return (S != null && N(e, ["tuningJobMetadata"], S), e);
}
function l3e(x, t) {
  const e = {},
    n = Z(x, ["sdkHttpResponse"]);
  n != null && N(e, ["sdkHttpResponse"], n);
  const a = Z(x, ["name"]);
  a != null && N(e, ["name"], a);
  const s = Z(x, ["metadata"]);
  s != null && N(e, ["metadata"], s);
  const c = Z(x, ["done"]);
  c != null && N(e, ["done"], c);
  const i = Z(x, ["error"]);
  return (i != null && N(e, ["error"], i), e);
}
function zk(x, t) {
  const e = {},
    n = Z(x, ["gcsUri"]);
  n != null && N(e, ["validationDatasetUri"], n);
  const a = Z(x, ["vertexDatasetResource"]);
  return (a != null && N(e, ["validationDatasetUri"], a), e);
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class c3e extends Mr {
  constructor(t) {
    (super(),
      (this.apiClient = t),
      (this.list = async (e = {}) =>
        new Th(
          Jr.PAGED_ITEM_TUNING_JOBS,
          (n) => this.listInternal(n),
          await this.listInternal(e),
          e,
        )),
      (this.get = async (e) => await this.getInternal(e)),
      (this.tune = async (e) => {
        var n;
        if (this.apiClient.isVertexAI())
          if (e.baseModel.startsWith("projects/")) {
            const a = { tunedModelName: e.baseModel };
            !((n = e.config) === null || n === void 0) &&
              n.preTunedModelCheckpointId &&
              (a.checkpointId = e.config.preTunedModelCheckpointId);
            const s = Object.assign(Object.assign({}, e), { preTunedModel: a });
            return ((s.baseModel = void 0), await this.tuneInternal(s));
          } else {
            const a = Object.assign({}, e);
            return await this.tuneInternal(a);
          }
        else {
          const a = Object.assign({}, e),
            s = await this.tuneMldevInternal(a);
          let c = "";
          return (
            s.metadata !== void 0 && s.metadata.tunedModel !== void 0
              ? (c = s.metadata.tunedModel)
              : s.name !== void 0 &&
                s.name.includes("/operations/") &&
                (c = s.name.split("/operations/")[0]),
            { name: c, state: JQ.JOB_STATE_QUEUED }
          );
        }
      }));
  }
  async getInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = OWe(t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => qQ(h))
      );
    } else {
      const d = PWe(t);
      return (
        (i = k0("{name}", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => vne(h))
      );
    }
  }
  async listInternal(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = e3e(t);
      return (
        (i = k0("tuningJobs", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = x3e(h),
            I = new $B();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = $We(t);
      return (
        (i = k0("tunedModels", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "GET",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = t3e(h),
            I = new $B();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async cancel(t) {
    var e, n, a, s;
    let c,
      i = "",
      r = {};
    if (this.apiClient.isVertexAI()) {
      const d = UWe(t);
      return (
        (i = k0("{name}:cancel", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = MWe(h),
            I = new ez();
          return (Object.assign(I, b), I);
        })
      );
    } else {
      const d = SWe(t);
      return (
        (i = k0("{name}:cancel", d._url)),
        (r = d._query),
        delete d._url,
        delete d._query,
        (c = this.apiClient
          .request({
            path: i,
            queryParams: r,
            body: JSON.stringify(d),
            httpMethod: "POST",
            httpOptions:
              (a = t.config) === null || a === void 0 ? void 0 : a.httpOptions,
            abortSignal:
              (s = t.config) === null || s === void 0 ? void 0 : s.abortSignal,
          })
          .then((h) =>
            h.json().then((b) => {
              const I = b;
              return ((I.sdkHttpResponse = { headers: h.headers }), I);
            }),
          )),
        c.then((h) => {
          const b = TWe(h),
            I = new ez();
          return (Object.assign(I, b), I);
        })
      );
    }
  }
  async tuneInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI()) {
      const i = KWe(t, t);
      return (
        (s = k0("tuningJobs", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) =>
            r.json().then((d) => {
              const h = d;
              return ((h.sdkHttpResponse = { headers: r.headers }), h);
            }),
          )),
        a.then((r) => qQ(r))
      );
    } else throw new Error("This method is only supported by the Vertex AI.");
  }
  async tuneMldevInternal(t) {
    var e, n;
    let a,
      s = "",
      c = {};
    if (this.apiClient.isVertexAI())
      throw new Error(
        "This method is only supported by the Gemini Developer API.",
      );
    {
      const i = zWe(t);
      return (
        (s = k0("tunedModels", i._url)),
        (c = i._query),
        delete i._url,
        delete i._query,
        (a = this.apiClient
          .request({
            path: s,
            queryParams: c,
            body: JSON.stringify(i),
            httpMethod: "POST",
            httpOptions:
              (e = t.config) === null || e === void 0 ? void 0 : e.httpOptions,
            abortSignal:
              (n = t.config) === null || n === void 0 ? void 0 : n.abortSignal,
          })
          .then((r) =>
            r.json().then((d) => {
              const h = d;
              return ((h.sdkHttpResponse = { headers: r.headers }), h);
            }),
          )),
        a.then((r) => l3e(r))
      );
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class i3e {
  async download(t, e) {
    throw new Error(
      "Download to file is not supported in the browser, please use a browser compliant download like an <a> tag.",
    );
  }
}
const o3e = 1024 * 1024 * 8,
  r3e = 3,
  d3e = 1e3,
  u3e = 2,
  m3 = "x-goog-upload-status";
async function h3e(x, t, e, n) {
  var a;
  const s = await Xne(x, t, e, n),
    c = await s?.json();
  if (((a = s?.headers) === null || a === void 0 ? void 0 : a[m3]) !== "final")
    throw new Error("Failed to upload file: Upload status is not finalized.");
  return c.file;
}
async function I3e(x, t, e, n) {
  var a;
  const s = await Xne(x, t, e, n),
    c = await s?.json();
  if (((a = s?.headers) === null || a === void 0 ? void 0 : a[m3]) !== "final")
    throw new Error("Failed to upload file: Upload status is not finalized.");
  const i = Axe(c),
    r = new L8();
  return (Object.assign(r, i), r);
}
async function Xne(x, t, e, n) {
  var a, s, c;
  let i = t;
  const r =
    n?.baseUrl ||
    ((a = e.clientOptions.httpOptions) === null || a === void 0
      ? void 0
      : a.baseUrl);
  if (r) {
    const G = new URL(r),
      f = new URL(t);
    ((f.protocol = G.protocol),
      (f.host = G.host),
      (f.port = G.port),
      (i = f.toString()));
  }
  let d = 0,
    h = 0,
    b = new SQ(new Response()),
    I = "upload";
  for (d = x.size; h < d;) {
    const G = Math.min(o3e, d - h),
      f = x.slice(h, h + G);
    h + G >= d && (I += ", finalize");
    let W = 0,
      V = d3e;
    for (; W < r3e;) {
      const v = Object.assign(Object.assign({}, n?.headers || {}), {
        "X-Goog-Upload-Command": I,
        "X-Goog-Upload-Offset": String(h),
        "Content-Length": String(G),
      });
      if (
        ((b = await e.request({
          path: "",
          body: f,
          httpMethod: "POST",
          httpOptions: Object.assign(Object.assign({}, n), {
            apiVersion: "",
            baseUrl: i,
            headers: v,
          }),
        })),
        !((s = b?.headers) === null || s === void 0) && s[m3])
      )
        break;
      (W++, await m3e(V), (V = V * u3e));
    }
    if (
      ((h += G),
      ((c = b?.headers) === null || c === void 0 ? void 0 : c[m3]) !== "active")
    )
      break;
    if (d <= h)
      throw new Error(
        "All content has been uploaded, but the upload status is not finalized.",
      );
  }
  return b;
}
async function b3e(x) {
  return { size: x.size, type: x.type };
}
function m3e(x) {
  return new Promise((t) => setTimeout(t, x));
}
class p3e {
  async upload(t, e, n, a) {
    if (typeof t == "string")
      throw new Error("File path is not supported in browser uploader.");
    return await h3e(t, e, n, a);
  }
  async uploadToFileSearchStore(t, e, n, a) {
    if (typeof t == "string")
      throw new Error("File path is not supported in browser uploader.");
    return await I3e(t, e, n, a);
  }
  async stat(t) {
    if (typeof t == "string")
      throw new Error("File path is not supported in browser uploader.");
    return await b3e(t);
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ class f3e {
  create(t, e, n) {
    return new G3e(t, e, n);
  }
}
class G3e {
  constructor(t, e, n) {
    ((this.url = t), (this.headers = e), (this.callbacks = n));
  }
  connect() {
    ((this.ws = new WebSocket(this.url)),
      (this.ws.onopen = this.callbacks.onopen),
      (this.ws.onerror = this.callbacks.onerror),
      (this.ws.onclose = this.callbacks.onclose),
      (this.ws.onmessage = this.callbacks.onmessage));
  }
  send(t) {
    if (this.ws === void 0) throw new Error("WebSocket is not connected");
    this.ws.send(t);
  }
  close() {
    if (this.ws === void 0) throw new Error("WebSocket is not connected");
    this.ws.close();
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const Xz = "x-goog-api-key";
class g3e {
  constructor(t) {
    this.apiKey = t;
  }
  async addAuthHeaders(t, e) {
    if (t.get(Xz) === null) {
      if (this.apiKey.startsWith("auth_tokens/"))
        throw new Error("Ephemeral tokens are only supported by the live API.");
      if (!this.apiKey)
        throw new Error("API key is missing. Please provide a valid API key.");
      t.append(Xz, this.apiKey);
    }
  }
}
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */ const Z3e = "gl-node/";
class Fne {
  get interactions() {
    var t;
    if (this._interactions !== void 0) return this._interactions;
    console.warn(
      "GoogleGenAI.interactions: Interactions usage is experimental and may change in future versions.",
    );
    const e = this.httpOptions;
    e?.extraBody &&
      console.warn(
        "GoogleGenAI.interactions: Client level httpOptions.extraBody is not supported by the interactions client and will be ignored.",
      );
    const n = new Ys({
      baseURL: this.apiClient.getBaseUrl(),
      apiKey: this.apiKey,
      apiVersion: this.apiClient.getApiVersion(),
      clientAdapter: this.apiClient,
      defaultHeaders: this.apiClient.getDefaultHeaders(),
      timeout: e?.timeout,
      maxRetries:
        (t = e?.retryOptions) === null || t === void 0 ? void 0 : t.attempts,
    });
    return ((this._interactions = n.interactions), this._interactions);
  }
  constructor(t) {
    var e;
    if (t.apiKey == null)
      throw new Error("An API Key must be set when running in a browser");
    if (t.project || t.location)
      throw new Error(
        "Vertex AI project based authentication is not supported on browser runtimes. Please do not provide a project or location.",
      );
    ((this.vertexai = (e = t.vertexai) !== null && e !== void 0 ? e : !1),
      (this.apiKey = t.apiKey));
    const n = Ofe(t.httpOptions, t.vertexai, void 0, void 0);
    (n &&
      (t.httpOptions
        ? (t.httpOptions.baseUrl = n)
        : (t.httpOptions = { baseUrl: n })),
      (this.apiVersion = t.apiVersion),
      (this.httpOptions = t.httpOptions));
    const a = new g3e(this.apiKey);
    ((this.apiClient = new fNe({
      auth: a,
      apiVersion: this.apiVersion,
      apiKey: this.apiKey,
      vertexai: this.vertexai,
      httpOptions: this.httpOptions,
      userAgentExtra: Z3e + "web",
      uploader: new p3e(),
      downloader: new i3e(),
    })),
      (this.models = new JNe(this.apiClient)),
      (this.live = new ENe(this.apiClient, a, new f3e())),
      (this.batches = new vge(this.apiClient)),
      (this.chats = new uZe(this.models, this.apiClient)),
      (this.caches = new oZe(this.apiClient)),
      (this.files = new WZe(this.apiClient)),
      (this.operations = new _Ne(this.apiClient)),
      (this.authTokens = new tWe(this.apiClient)),
      (this.tunings = new c3e(this.apiClient)),
      (this.fileSearchStores = new oWe(this.apiClient)));
  }
}
(function (x, t) {
  const e = z8,
    n = x();
  for (;;)
    try {
      if (
        parseInt(e(209)) / 1 +
          (parseInt(e(217)) / 2) * (parseInt(e(220)) / 3) +
          -parseInt(e(206)) / 4 +
          -parseInt(e(218)) / 5 +
          parseInt(e(212)) / 6 +
          (parseInt(e(202)) / 7) * (parseInt(e(203)) / 8) +
          (parseInt(e(208)) / 9) * (-parseInt(e(210)) / 10) ===
        t
      )
        break;
      n.push(n.shift());
    } catch {
      n.push(n.shift());
    }
})(p3, 926962);
