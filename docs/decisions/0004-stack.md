# ADR 0004: TypeScript van scherm tot server
Status: voorstel, voor issue #2

Het scherm is React, de server is Node, beide in TypeScript. Rekenregels staan één keer in `shared/`. Node voert TypeScript direct uit, dus de server heeft geen bouwstap. Opslag bestaat uit JSON-bestanden in `data/`: één gezin, één proces, ongeveer honderd metingen per dag. Een database kan later zonder het scherm te raken.

Het eerdere idee van FastAPI met Python is niet gekozen, omdat dezelfde berekeningen dan in twee talen nodig zijn. Docker is niet nodig om te starten en kan later als verpakking.

Koppelingen zijn losse bestanden met één functie, `read()`. Home Assistant is er één van en niet verplicht, zoals een eerder voorstel in PR #1 (ADR 0001) wel doet. De voorbeeldwoning spreekt dezelfde protocollen als echte apparaten, zodat de demo en de tests de echte koppelingen gebruiken.
