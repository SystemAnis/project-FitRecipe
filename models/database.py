"""Istanza condivisa di Flask-SQLAlchemy.

Il database viene inizializzato in ``main.create_app`` tramite ``db.init_app``.
Tenerlo separato dai modelli evita import circolari.
"""

from flask_sqlalchemy import SQLAlchemy

# Istanza unica usata da tutti i modelli e dalle rotte.
db = SQLAlchemy()
