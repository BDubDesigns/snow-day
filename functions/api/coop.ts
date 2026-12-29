// POST /api/coop: where two players' phones find each other (README, "Two players"). It uses the D1
// database bound as TUNING on the Pages project, with the tables in src/server/coop.sql.
import { coop } from '../../src/data/coop';
import { tuning } from '../../src/data/tuning';
import { meetingEndpoint } from '../../src/server/meeting';

export const onRequest = meetingEndpoint(tuning.game, coop.rooms);
