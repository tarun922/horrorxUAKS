/** a systemd user service, so UAKS starts at login and restarts if it stops */
import path from "node:path";

export const unit = (dir) => `[Unit]
Description=horrorxUAKS gateway
After=network-online.target

[Service]
ExecStart=${process.execPath} ${path.join(dir, "bin/uaks.js")} start
WorkingDirectory=${dir}
Environment=PATH=${path.dirname(process.execPath)}:/usr/local/bin:/usr/bin:/bin
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
`;
