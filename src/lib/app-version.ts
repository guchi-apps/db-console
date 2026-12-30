import packageJson from "../../package.json";

/**
 * 画面に出す現在のアプリバージョン。正は `package.json` の `version` で、
 * develop→mainの公開の版上げ（`release-flow-version.yml`）だけが更新する。
 */
export const APP_VERSION = packageJson.version;
