[Unit]
Description=Mehrana website (live)
After=network.target

[Service]
User=__USER__
WorkingDirectory=__LIVE__
EnvironmentFile=__LIVE__/.env
ExecStart=__NODE__ server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
