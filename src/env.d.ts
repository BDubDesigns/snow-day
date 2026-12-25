/// <reference types="vite/client" />

// The build's branch and commit, from vite.config.ts (for the playtest log).
interface ImportMetaEnv {
  readonly VITE_BRANCH: string;
  readonly VITE_COMMIT: string;
}
