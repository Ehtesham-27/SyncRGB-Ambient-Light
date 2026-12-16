#!/usr/bin/env bash
echo "========================================================"
echo "        SyncRGB Ambient Light - Linux Firewall Setup"
echo "========================================================"
echo ""
echo "This script adds a firewall rule allowing incoming"
echo "connections on Port 5000 (TCP) for your phone/client."
echo ""

if command -v ufw &>/dev/null; then
    echo "Configuring UFW (Uncomplicated Firewall)..."
    sudo ufw allow 5000/tcp comment "SyncRGB Ambient Light"
    sudo ufw status | grep 5000 || true
elif command -v firewall-cmd &>/dev/null; then
    echo "Configuring firewalld..."
    sudo firewall-cmd --add-port=5000/tcp --permanent
    sudo firewall-cmd --reload
elif command -v iptables &>/dev/null; then
    echo "Adding iptables rule..."
    sudo iptables -A INPUT -p tcp --dport 5000 -j ACCEPT
else
    echo "No recognized firewall tool (ufw/firewalld/iptables) found."
fi

echo ""
echo "Firewall setup completed. Port 5000 is open."
