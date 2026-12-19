"""Rotte API per il catalogo degli alimenti.

Espone le operazioni CRUD principali su ``Food`` e gestisce l'upload
delle immagini con ``multipart/form-data``.
"""

import math
import os
import uuid

from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError
from werkzeug.utils import secure_filename

from models import db, Food

# Blueprint montato su /api/foods.
ingredients_bp = Blueprint("ingredients", __name__, url_prefix="/api/foods")

# Estensioni immagine accettate dal form di creazione alimento.
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}


def allowed_file(filename):
    """Verifica se l'estensione del file è tra quelle consentite.

    Args:
        filename: nome originale del file caricato.

    Returns:
        bool: True se l'estensione è ammessa, False altrimenti.
    """
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def parse_float(value, field_name, default=None):
    """Converte un valore del form in float con validazione.

    Args:
        value: valore grezzo ricevuto dal form (stringa o None).
        field_name: nome del campo, usato nei messaggi di errore.
        default: valore restituito se il campo è vuoto.

    Returns:
        float | None: numero validato oppure il default.

    Raises:
        ValueError: se il valore non è un numero finito e non negativo.
    """
    if value is None or str(value).strip() == "":
        return default
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"Il campo '{field_name}' deve essere un numero")
    if not math.isfinite(number):
        raise ValueError(f"Il campo '{field_name}' deve essere un numero valido")
    if number < 0:
        raise ValueError(f"Il campo '{field_name}' non può essere negativo")
    return number


@ingredients_bp.route("", methods=["GET"])
def get_foods():
    """Restituisce il catalogo alimenti, con ricerca opzionale per nome.

    Query string:
        q: testo da cercare nel nome (case-insensitive).
    """
    query = request.args.get("q", "").strip()
    foods_query = Food.query
    if query:
        foods_query = foods_query.filter(Food.name.ilike(f"%{query}%"))
    foods = foods_query.order_by(Food.name.asc()).all()
    return jsonify([food.to_dict() for food in foods])


@ingredients_bp.route("", methods=["POST"])
def create_food():
    """Crea un nuovo alimento da un form multipart.

    Campi form:
        name: nome obbligatorio e univoco.
        protein_100g, carbs_100g, fats_100g: macro per 100 g.
        kcal_100g: calorie opzionali (altrimenti calcolate).
        unit_weight_g: peso opzionale di un pezzo.
        image: file immagine opzionale (png, jpg, jpeg, webp).
    """
    name = request.form.get("name", "").strip()
    if not name:
        return jsonify({"error": "Il nome dell'alimento è obbligatorio"}), 400

    # Confronto case-insensitive per evitare duplicati tipo "Avena" / "avena".
    if Food.query.filter(func.lower(Food.name) == name.lower()).first():
        return jsonify({"error": "Esiste già un alimento con questo nome"}), 409

    try:
        protein_100g = parse_float(request.form.get("protein_100g"), "protein_100g", 0.0)
        carbs_100g = parse_float(request.form.get("carbs_100g"), "carbs_100g", 0.0)
        fats_100g = parse_float(request.form.get("fats_100g"), "fats_100g", 0.0)
        kcal_100g = parse_float(request.form.get("kcal_100g"), "kcal_100g", None)
        unit_weight_g = parse_float(request.form.get("unit_weight_g"), "unit_weight_g", None)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if unit_weight_g is not None and unit_weight_g <= 0:
        return jsonify({"error": "Il campo 'unit_weight_g' deve essere maggiore di 0"}), 400

    # Salvataggio immagine: nome UUID per evitare collisioni e path traversal.
    image_filename = None
    file = request.files.get("image")
    if file and file.filename:
        if not allowed_file(file.filename):
            return jsonify({
                "error": "Estensione immagine non valida (ammesse: png, jpg, jpeg, webp)"
            }), 400
        ext = file.filename.rsplit(".", 1)[1].lower()
        image_filename = f"{uuid.uuid4().hex}.{ext}"
        save_path = os.path.join(
            current_app.config["UPLOAD_FOLDER"],
            secure_filename(image_filename),
        )
        file.save(save_path)

    food = Food(
        name=name,
        protein_100g=protein_100g,
        carbs_100g=carbs_100g,
        fats_100g=fats_100g,
        kcal_100g=kcal_100g,
        unit_weight_g=unit_weight_g,
        image_filename=image_filename,
    )

    try:
        db.session.add(food)
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        # Evita di lasciare nel filesystem un'immagine orfana se il salvataggio fallisce
        if image_filename:
            image_path = os.path.join(current_app.config["UPLOAD_FOLDER"], image_filename)
            if os.path.exists(image_path):
                os.remove(image_path)
        return jsonify({"error": "Impossibile salvare l'alimento"}), 500

    return jsonify(food.to_dict()), 201


@ingredients_bp.route("/<int:food_id>", methods=["DELETE"])
def delete_food(food_id):
    """Elimina un alimento e la sua immagine dal catalogo.

    Args:
        food_id: id dell'alimento da eliminare.
    """
    food = Food.query.get_or_404(food_id)
    image_filename = food.image_filename

    db.session.delete(food)
    db.session.commit()

    # L'immagine viene rimossa solo dopo il commit, così non si perde il file
    # se il database rifiuta la cancellazione.
    if image_filename:
        image_path = os.path.join(current_app.config["UPLOAD_FOLDER"], image_filename)
        if os.path.exists(image_path):
            os.remove(image_path)

    return jsonify({"message": "Alimento eliminato"})
