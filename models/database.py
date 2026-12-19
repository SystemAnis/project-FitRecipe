"""
FitRecipe — Istanza condivisa di Flask-SQLAlchemy.

Autore: Anis Ravera
Data: 19/12/2026
Versione: 1.0.7

Il database viene inizializzato in ``main.create_app`` tramite ``db.init_app``.
Tenerlo separato dai modelli evita import circolari.
"""

from flask_sqlalchemy import SQLAlchemy

# Istanza unica usata da tutti i modelli e dalle rotte.
db = SQLAlchemy()
