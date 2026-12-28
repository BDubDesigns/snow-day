// GET /api/tuning: what's been sent to one device by its code, for Settings, Live tuning. Kept in the D1
// database bound as TUNING on the Pages project. The site can only read it: README, "Live tuning".
import { tuning } from '../../src/data/tuning';
import { tuningEndpoint } from '../../src/tuning/endpoint';

export const onRequest = tuningEndpoint(tuning.game);
