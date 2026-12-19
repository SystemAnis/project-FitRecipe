"""Punto di ingresso dell'applicazione FitRecipe.

Configura Flask, il database SQLite, la cartella per le immagini caricate
e registra i blueprint delle API. L'app viene creata tramite la factory
``create_app`` così può essere importata anche dai test e dagli script.
"""

import os

from flask import Flask, jsonify, render_template

from models import db
from routes.ingredients_route import ingredients_bp
from routes.tabs_route import tabs_bp


def create_app():
    """Crea e configura l'istanza Flask di FitRecipe.

    Returns:
        Flask: applicazione pronta per essere avviata o testata.
    """
    app = Flask(__name__)

    base_dir = os.path.abspath(os.path.dirname(__file__))

   # Configurazione SQLite in cartella dedicata (adatta per i volumi Docker)
    data_dir = os.path.join(base_dir, "data")
    default_db_path = os.path.join(data_dir, "fitrecipe.db")
    db_path = os.path.abspath(os.environ.get("SQLITE_DB_PATH", default_db_path))
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    app.config["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{db_path}"
    
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    # Le immagini degli alimenti vengono servite da Flask tramite /static.
    app.config["UPLOAD_FOLDER"] = os.path.join(base_dir, "static", "uploads", "foods")
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # Limite upload: 5 MB

    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

    db.init_app(app)
    app.register_blueprint(ingredients_bp)
    app.register_blueprint(tabs_bp)

    @app.errorhandler(413)
    def file_too_large(_error):
        """Restituisce un errore JSON quando un file supera il limite di 5 MB."""
        return jsonify({"error": "File troppo grande (massimo 5 MB)"}), 413

    @app.route("/")
    def index():
        """Renderizza la dashboard principale del frontend."""
        return render_template("index.html")

    # Crea le tabelle mancanti al primo avvio (SQLite non ha migrazioni automatiche).
    with app.app_context():
        db.create_all()

    return app


if __name__ == "__main__":
    app = create_app()
    app.run(debug=True, port=5000)
