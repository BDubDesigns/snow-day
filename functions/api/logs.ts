// POST /api/logs: Settings, Send it, and Report a problem. Kept in the LOGS KV namespace (bound on the Pages project, for
// preview and production) for logs.upload.keepDays. There's no way to read a log back through the
// site, on purpose: see "Playtest log" in the README.
import { logsEndpoint } from '@qcfailed/kit/logs/endpoint';
import { logs } from '../../src/data/logs';
import { logsSchema } from '../../src/data/schema';
import { gated } from '../../src/server/logGate';

const { upload, report } = logsSchema.parse(logs);
// Cloudflare's own cache, which TypeScript's browser types don't know.
const notes = (globalThis as { caches?: { default?: Cache } }).caches?.default;

export const onRequest = gated(logsEndpoint(upload), { ...upload, site: report.site }, { notes });
