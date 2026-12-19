"""
FitRecipe — Punto di ingresso dell'applicazione.

Autore: Anis Ravera
Data: 19/12/2026
Versione: 1.0.7

Configura Flask, il database SQLite, la cartella per le immagini caricate
e registra i blueprint delle API. L'app viene creata tramite la factory
``create_app`` così può essere importata anche dai test e dagli script.
"""

import os

from flask import Flask, jsonify, render_template
from sqlalchemy import inspect, text

from models import db
from routes.ingredients_route import ingredients_bp
from routes.tabs_route import tabs_bp


def _ensure_meal_food_order_column():
    """Aggiunge ``order_index`` a ``meal_foods`` se il DB è stato creato prima.

    ``db.create_all()`` crea solo le tabelle mancanti e non modifica quelle
    esistenti. La migrazione è idempotente: se la colonna esiste già non fa
    nulla; altrimenti la aggiunge e numera gli alimenti già salvati.
    """
    inspector = inspect(db.engine)
    if "meal_foods" not in inspector.get_table_names():
        return

    columns = {col["name"] for col in inspector.get_columns("meal_foods")}
    if "order_index" in columns:
        return

    with db.engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE meal_foods "
                "ADD COLUMN order_index INTEGER NOT NULL DEFAULT 0"
            )
        )
        # Rinumera le righe esistenti partendo da 0 per ogni pasto.
        rows = conn.execute(
            text("SELECT id, meal_id FROM meal_foods ORDER BY meal_id ASC, id ASC")
        ).fetchall()
        counters = {}
        for item_id, meal_id in rows:
            idx = counters.get(meal_id, 0)
            conn.execute(
                text("UPDATE meal_foods SET order_index = :idx WHERE id = :id"),
                {"idx": idx, "id": item_id},
            )
            counters[meal_id] = idx + 1


def create_app():
    """Crea e configura l'istanza Flask di FitRecipe.

    Returns:
        Flask: applicazione pronta per essere avviata o testata.
    """
    app = Flask(__name__)

    base_dir = os.path.abspath(os.path.dirname(__file__))

    # Database SQLite nella cartella ``data`` (persistita come volume Docker).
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

    with app.app_context():
        # Crea le tabelle mancanti, poi applica la migrazione della colonna ordine.
        db.create_all()
        _ensure_meal_food_order_column()

    return app


if __name__ == "__main__":
    app = create_app()
    app.run(debug=True, port=5000)
