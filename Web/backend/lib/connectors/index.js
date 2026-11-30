'use strict';

/*
  Adding a source type

  1. Create connectors/type-<name>.js exporting a descriptor:
       { types: ['<name>'],            // type names this module answers to (required)
         handler: async (pCtx) => rows, // required, see below
         keyless: true,                 // optional: the type stores no connection key (like push)
         readConfig: (pConfig) => cfg,  // optional: reshape the parsed key before the handler runs
         errorClasses: [MyError] }      // optional: error classes whose .code maps to a fixed reason
     The handler gets pCtx = { source, config, opts, signal, helpers }. Every network read goes
     through pCtx.helpers (fetchText, fetchLogTail, fetchFollowingText, resolveSafeAddress), which
     live in source-connector.js with the SSRF guard. A connector never opens a socket itself.
     Throw pCtx.helpers.fail('<REASONS key>') for failures; other errors become "Source unreachable".
  2. Add one Register(require('./type-<name>')) line below.
  3. That is all the backend needs: the dispatcher in source-connector.js and the accepted types
     in validators.js both read this registry.

  Still by hand (not read from here; tests/source-registry.test.mjs fails if one is missing):
    - Web/frontend/scripts/editor/source-types.js   the editor form entry
    - Web/frontend/scripts/editor/generator.js      a rank in RICH_TYPES
    - mcp/hibeam-server.mjs                         the SOURCE_TYPES list
  A new REASONS text, if the type needs one, is added in source-connector.js.
*/

const _byType = new Map();

function Register(pDescriptor)
{
  const tmpD = pDescriptor;
  if (!tmpD || !Array.isArray(tmpD.types) || tmpD.types.length === 0
    || !tmpD.types.every((pT) => typeof pT === 'string' && /^[a-z][a-z0-9_]*$/.test(pT)))
  {
    throw new Error('connector descriptor needs types: [string]');
  }
  if (typeof tmpD.handler !== 'function') throw new Error('connector descriptor needs a handler function');
  for (const tmpType of tmpD.types)
  {
    if (_byType.has(tmpType)) throw new Error(`source type already registered: ${tmpType}`);
  }
  for (const tmpType of tmpD.types) _byType.set(tmpType, tmpD);
}

// For tests that register a fake type and clean up after.
function Unregister(pType)
{
  return _byType.delete(pType);
}

// The descriptor for a type, or null. Own entries only, so 'constructor' or '__proto__' are unknown.
function Get(pType)
{
  return typeof pType === 'string' && _byType.has(pType) ? _byType.get(pType) : null;
}

// Registered type names, in registration order.
function Types()
{
  return [..._byType.keys()];
}

function IsKeyless(pType)
{
  const tmpD = Get(pType);
  return Boolean(tmpD && tmpD.keyless);
}

// Order is the order shown in the validator's "type must be one of" message.
Register(require('./type-excel'));
Register(require('./type-scrape'));
Register(require('./type-logs'));
Register(require('./type-rest').rest);
Register(require('./type-sql'));
Register(require('./type-rest').json);
Register(require('./type-csv'));
Register(require('./type-prometheus'));
Register(require('./type-push'));

module.exports = { Register, Unregister, Get, Types, IsKeyless };
