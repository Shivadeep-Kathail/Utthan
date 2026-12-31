#!/bin/sh
# Installs the MongoDB server on GitHub's computers, which don't have it. The
# tests only need the program: they start and stop a database of their own.
#
# 8.0 is the version that Atlas uses for free databases. The commands are from
# https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-ubuntu/
set -eu

key=/usr/share/keyrings/mongodb-server-8.0.gpg
source="https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse"

curl -fsSL https://pgp.mongodb.com/server-8.0.asc -o "$RUNNER_TEMP/mongodb.asc"
sudo gpg --dearmor -o "$key" "$RUNNER_TEMP/mongodb.asc"
echo "deb [ arch=amd64,arm64 signed-by=$key ] $source" |
  sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list
sudo apt-get update
sudo apt-get install -y mongodb-org-server
mongod --version
