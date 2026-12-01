@echo off
rem Start de Formulier-bewaker en schrijft de uitvoer naar data\formulier-bewaker.log.
rem Bedoeld voor automatisch starten bij inloggen (zie README, "Automatisch starten").
cd /d "%~dp0"
if not exist data mkdir data
call npm start >> data\formulier-bewaker.log 2>&1
