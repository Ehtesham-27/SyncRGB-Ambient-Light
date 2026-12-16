# Phone / Browser Screen Sync

Turns any phone or tablet browser on the same Wi-Fi into an ambient light for your screen.

## Windows
1. Install Python packages once: `pip install -r ../requirements.txt`
2. Open **`windows/`** and double-click **`start_server.bat`** (run **`fix_firewall.bat`** as Admin if your phone can't connect).
3. Open the shown `http://...` link on your phone.

## Linux
```bash
cd linux
chmod +x *.sh && ./setup.sh && ./start_server.sh
```
*(Run `./fix_firewall.sh` if your phone can't connect.)*
