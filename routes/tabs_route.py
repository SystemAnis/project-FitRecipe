"""
FitRecipe — Rotte API per schede nutrizionali, giorni, pasti e righe pivot.

Autore: Anis Ravera
Data: 19/12/2026
Versione: 1.0.7

Il blueprint è montato su ``/api`` e gestisce l'intera gerarchia:
    /api/plans
    /api/plans/<id>/days
    /api/days/<id>/meals
    /api/meals/<id>/items
"""

import math

from flask import Blueprint, jsonify, request
from sqlalchemy.exc import SQLAlchemyError

from models import (
    MAX_PLANS_PER_USER,
    DayPlan,
    Food,
    Meal,
    MealFood,
    NutritionPlan,
    db,
)

tabs_bp = Blueprint("tabs", __name__, url_prefix="/api")

MAX_PLAN_NAME_LENGTH = 100
MAX_DAY_NAME_LENGTH = 80
MAX_MEAL_NAME_LENGTH = 80


# ---------------------------------------------------------------------------
# Utilità condivise
# ---------------------------------------------------------------------------

def json_body():
    """Restituisce il body JSON della richiesta come dizionario.

    Se il body è assente, non è JSON o non è un oggetto, restituisce ``{}``
    per evitare errori di tipo ``AttributeError`` nelle rotte.
    """
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def clean_name(value):
    """Normalizza un nome ricevuto dal client rimuovendo gli spazi esterni."""
    return value.strip() if isinstance(value, str) else ""


def _next_order_index(items):
    """Restituisce il primo ``order_index`` libero per una collezione.

    Usa il massimo esistente + 1, così eventuali buchi lasciati da elementi
    eliminati non producono indici duplicati.
    """
    return max((item.order_index for item in items), default=-1) + 1


def _validate_id_order(raw_ids, existing_ids, field_name):
    """Verifica che ``raw_ids`` sia una permutazione esatta degli ID esistenti."""
    if not isinstance(raw_ids, list):
        return None, (
            jsonify({"error": f"'{field_name}' deve essere una lista di ID"}),
            400,
        )
    if any(isinstance(val, bool) or not isinstance(val, int) for val in raw_ids):
        return None, (
            jsonify({"error": f"'{field_name}' deve contenere solo ID interi"}),
            400,
        )
    if len(set(raw_ids)) != len(raw_ids):
        return None, (
            jsonify({"error": f"'{field_name}' contiene ID duplicati"}),
            400,
        )
    if set(raw_ids) != set(existing_ids):
        return None, (
            jsonify({"error": f"'{field_name}' non corrisponde agli elementi attuali"}),
            400,
        )
    return raw_ids, None


def _parse_optional_json_object():
    """Accetta POST senza body oppure JSON oggetto; rifiuta payload non validi."""
    raw_data = request.get_json(silent=True)
    if raw_data is None:
        if request.get_data(as_text=True).strip():
            return None, (jsonify({"error": "Payload JSON non valido"}), 400)
        return {}, None
    if not isinstance(raw_data, dict):
        return None, (jsonify({"error": "Payload JSON non valido"}), 400)
    return raw_data, None


def _resolve_copy_name(data, source_name, max_length, label):
    """Sceglie il nome della copia rispettando il limite della colonna."""
    suffix = " (Copia)"
    raw_name = data.get("name")

    if raw_name is None or (isinstance(raw_name, str) and not raw_name.strip()):
        return f"{source_name[: max_length - len(suffix)].rstrip()}{suffix}", None
    if not isinstance(raw_name, str):
        return None, (
            jsonify({"error": f"Il nome {label} deve essere una stringa"}),
            400,
        )

    name = raw_name.strip()
    if len(name) > max_length:
        return None, (
            jsonify({
                "error": f"Il nome {label} è troppo lungo (max {max_length} caratteri)"
            }),
            400,
        )
    return name, None


# ---------------------------------------------------------------------------
# Schede nutrizionali (massimo 4)
# ---------------------------------------------------------------------------

@tabs_bp.route("/plans", methods=["GET"])
def get_plans():
    """Restituisce l'elenco delle schede senza il dettaglio di giorni e pasti."""
    plans = NutritionPlan.query.order_by(NutritionPlan.order_index.asc()).all()
    return jsonify([plan.to_dict(include_details=False) for plan in plans])


@tabs_bp.route("/plans/<int:plan_id>", methods=["GET"])
def get_plan_detail(plan_id):
    """Restituisce una scheda completa di giorni, pasti e alimenti."""
    plan = NutritionPlan.query.get_or_404(plan_id)
    return jsonify(plan.to_dict(include_details=True))


@tabs_bp.route("/plans", methods=["POST"])
def create_plan():
    """Crea una nuova scheda (massimo 4) con il primo giorno vuoto."""
    plans_count = NutritionPlan.query.count()
    if plans_count >= MAX_PLANS_PER_USER:
        return jsonify({
            "error": f"Puoi creare al massimo {MAX_PLANS_PER_USER} schede nutrizionali"
        }), 400

    data = json_body()
    name = clean_name(data.get("name")) or f"Scheda {plans_count + 1}"
    if len(name) > MAX_PLAN_NAME_LENGTH:
        return jsonify({
            "error": f"Il nome della scheda è troppo lungo (max {MAX_PLAN_NAME_LENGTH} caratteri)"
        }), 400

    plan = NutritionPlan(
        name=name,
        order_index=_next_order_index(NutritionPlan.query.all()),
    )
    first_day = DayPlan(name="Giorno 1", order_index=0, plan=plan)

    db.session.add(plan)
    db.session.add(first_day)
    db.session.commit()
    return jsonify(plan.to_dict(include_details=True)), 201


@tabs_bp.route("/plans/<int:plan_id>", methods=["PATCH"])
def rename_plan(plan_id):
    """Rinomina una scheda esistente."""
    plan = NutritionPlan.query.get_or_404(plan_id)
    data = json_body()
    new_name = clean_name(data.get("name"))
    if not new_name:
        return jsonify({"error": "Il nome della scheda non può essere vuoto"}), 400
    if len(new_name) > MAX_PLAN_NAME_LENGTH:
        return jsonify({
            "error": f"Il nome della scheda è troppo lungo (max {MAX_PLAN_NAME_LENGTH} caratteri)"
        }), 400

    plan.name = new_name
    db.session.commit()
    return jsonify(plan.to_dict(include_details=False))


@tabs_bp.route("/plans/<int:plan_id>", methods=["DELETE"])
def delete_plan(plan_id):
    """Elimina una scheda e, a cascata, tutti i suoi giorni e pasti."""
    plan = NutritionPlan.query.get_or_404(plan_id)
    db.session.delete(plan)
    db.session.commit()
    return jsonify({"message": "Scheda eliminata"})


@tabs_bp.route("/plans/<int:plan_id>/duplicate", methods=["POST"])
def duplicate_plan(plan_id):
    """Duplica una scheda completa rispettando il limite di 4 schede."""
    source = NutritionPlan.query.get_or_404(plan_id)

    if NutritionPlan.query.count() >= MAX_PLANS_PER_USER:
        return jsonify({
            "error": f"Puoi creare al massimo {MAX_PLANS_PER_USER} schede nutrizionali"
        }), 400

    data, err = _parse_optional_json_object()
    if err:
        return err

    new_name, err = _resolve_copy_name(
        data, source.name, MAX_PLAN_NAME_LENGTH, "della scheda"
    )
    if err:
        return err

    new_plan = NutritionPlan(
        name=new_name,
        order_index=_next_order_index(NutritionPlan.query.all()),
    )

    for day in source.days:
        new_day = DayPlan(plan=new_plan, name=day.name, order_index=day.order_index)
        for meal in day.meals:
            new_meal = Meal(day=new_day, name=meal.name, order_index=meal.order_index)
            for item in sorted(
                meal.items,
                key=lambda entry: (entry.order_index, entry.id),
            ):
                MealFood(
                    meal=new_meal,
                    food_id=item.food_id,
                    quantity=item.quantity,
                    unit_type=item.unit_type,
                    order_index=item.order_index,
                )

    try:
        db.session.add(new_plan)
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        return jsonify({"error": "Impossibile duplicare la scheda"}), 500

    return jsonify(new_plan.to_dict(include_details=True)), 201


# ---------------------------------------------------------------------------
# Giorni e pasti
# ---------------------------------------------------------------------------

@tabs_bp.route("/plans/<int:plan_id>/days", methods=["POST"])
def add_day(plan_id):
    """Aggiunge un giorno alla scheda indicata."""
    plan = NutritionPlan.query.get_or_404(plan_id)
    data = json_body()
    name = clean_name(data.get("name")) or f"Giorno {len(plan.days) + 1}"
    if len(name) > MAX_DAY_NAME_LENGTH:
        return jsonify({
            "error": f"Il nome del giorno è troppo lungo (max {MAX_DAY_NAME_LENGTH} caratteri)"
        }), 400

    day = DayPlan(
        plan_id=plan.id,
        name=name,
        order_index=_next_order_index(plan.days),
    )
    db.session.add(day)
    db.session.commit()
    return jsonify(day.to_dict()), 201


@tabs_bp.route("/days/<int:day_id>", methods=["PATCH"])
def rename_day(day_id):
    """Rinomina un giorno esistente."""
    day = DayPlan.query.get_or_404(day_id)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Payload JSON non valido"}), 400

    new_name = str(data.get("name", "")).strip()
    if not new_name:
        return jsonify({"error": "Il nome del giorno non può essere vuoto"}), 400
    if len(new_name) > MAX_DAY_NAME_LENGTH:
        return jsonify({
            "error": f"Il nome del giorno è troppo lungo (max {MAX_DAY_NAME_LENGTH} caratteri)"
        }), 400

    day.name = new_name
    db.session.commit()
    return jsonify(day.to_dict())


@tabs_bp.route("/days/<int:day_id>", methods=["DELETE"])
def delete_day(day_id):
    """Elimina un giorno e, a cascata, i suoi pasti e le righe pivot."""
    day = DayPlan.query.get_or_404(day_id)
    db.session.delete(day)
    db.session.commit()
    return jsonify({"message": "Giorno eliminato"})


@tabs_bp.route("/days/<int:day_id>/duplicate", methods=["POST"])
def duplicate_day(day_id):
    """Duplica un giorno con tutti i suoi pasti nella stessa scheda."""
    source = DayPlan.query.get_or_404(day_id)
    plan = source.plan

    data, err = _parse_optional_json_object()
    if err:
        return err

    new_name, err = _resolve_copy_name(
        data, source.name, MAX_DAY_NAME_LENGTH, "del giorno"
    )
    if err:
        return err

    new_day = DayPlan(
        plan_id=plan.id,
        name=new_name,
        order_index=_next_order_index(plan.days),
    )

    for meal in source.meals:
        new_meal = Meal(day=new_day, name=meal.name, order_index=meal.order_index)
        for item in sorted(
            meal.items,
            key=lambda entry: (entry.order_index, entry.id),
        ):
            MealFood(
                meal=new_meal,
                food_id=item.food_id,
                quantity=item.quantity,
                unit_type=item.unit_type,
                order_index=item.order_index,
            )

    try:
        db.session.add(new_day)
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        return jsonify({"error": "Impossibile duplicare il giorno"}), 500

    return jsonify(new_day.to_dict()), 201


@tabs_bp.route("/days/<int:day_id>/meals", methods=["POST"])
def add_meal(day_id):
    """Aggiunge un pasto al giorno indicato."""
    day = DayPlan.query.get_or_404(day_id)
    data = json_body()
    name = clean_name(data.get("name"))
    if not name:
        return jsonify({"error": "Il nome del pasto è obbligatorio"}), 400
    if len(name) > MAX_MEAL_NAME_LENGTH:
        return jsonify({
            "error": f"Il nome del pasto è troppo lungo (max {MAX_MEAL_NAME_LENGTH} caratteri)"
        }), 400

    meal = Meal(
        day_id=day.id,
        name=name,
        order_index=_next_order_index(day.meals),
    )
    db.session.add(meal)
    db.session.commit()
    return jsonify(meal.to_dict()), 201


@tabs_bp.route("/meals/<int:meal_id>", methods=["PATCH"])
def rename_meal(meal_id):
    """Rinomina un pasto esistente."""
    meal = Meal.query.get_or_404(meal_id)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Payload JSON non valido"}), 400

    new_name = str(data.get("name", "")).strip()
    if not new_name:
        return jsonify({"error": "Il nome del pasto non può essere vuoto"}), 400
    if len(new_name) > MAX_MEAL_NAME_LENGTH:
        return jsonify({
            "error": f"Il nome del pasto è troppo lungo (max {MAX_MEAL_NAME_LENGTH} caratteri)"
        }), 400

    meal.name = new_name
    db.session.commit()
    return jsonify(meal.to_dict())


@tabs_bp.route("/meals/<int:meal_id>", methods=["DELETE"])
def delete_meal(meal_id):
    """Elimina un pasto e, a cascata, le righe pivot dei suoi alimenti."""
    meal = Meal.query.get_or_404(meal_id)
    db.session.delete(meal)
    db.session.commit()
    return jsonify({"message": "Pasto eliminato"})


@tabs_bp.route("/days/<int:day_id>/meals/reorder", methods=["PATCH"])
def reorder_meals(day_id):
    """Aggiorna l'ordine dei pasti di un giorno.

    Body JSON:
        meal_ids: lista completa e ordinata degli ID dei pasti del giorno.
    """
    day = DayPlan.query.get_or_404(day_id)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Payload JSON non valido"}), 400

    meal_map = {meal.id: meal for meal in day.meals}
    ordered_ids, err = _validate_id_order(
        data.get("meal_ids"), meal_map.keys(), "meal_ids"
    )
    if err:
        return err

    for idx, meal_id in enumerate(ordered_ids):
        meal_map[meal_id].order_index = idx

    try:
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        return jsonify({"error": "Impossibile riordinare i pasti"}), 500

    db.session.refresh(day)
    return jsonify(day.to_dict())


# ---------------------------------------------------------------------------
# Alimenti nei pasti (tabella pivot)
# ---------------------------------------------------------------------------

@tabs_bp.route("/meals/<int:meal_id>/items", methods=["POST"])
def add_food_to_meal(meal_id):
    """Aggiunge un alimento a un pasto con quantità e unità di misura.

    Body JSON:
        food_id: id dell'alimento.
        quantity: quantità maggiore di zero.
        unit_type: "g" per grammi oppure "pz" per pezzi.
    """
    meal = Meal.query.get_or_404(meal_id)
    data = json_body()

    unit_type = data.get("unit_type", "g")

    try:
        food_id = int(data.get("food_id"))
        quantity = float(data.get("quantity", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "food_id e quantity devono essere numeri validi"}), 400

    if not math.isfinite(quantity) or quantity <= 0:
        return jsonify({
            "error": "Seleziona un alimento e inserisci una quantità maggiore di 0"
        }), 400
    if unit_type not in ("g", "pz"):
        return jsonify({"error": "unit_type deve essere 'g' oppure 'pz'"}), 400

    food = Food.query.get_or_404(food_id)
    if unit_type == "pz" and not food.unit_weight_g:
        return jsonify({
            "error": f"L'alimento '{food.name}' non ha un peso unitario impostato per il conteggio a pezzi"
        }), 400

    entry = MealFood(
        meal_id=meal.id,
        food_id=food.id,
        quantity=quantity,
        unit_type=unit_type,
        order_index=_next_order_index(meal.items),
    )
    db.session.add(entry)
    db.session.commit()
    return jsonify(meal.to_dict()), 201


@tabs_bp.route("/meal-items/<int:item_id>", methods=["PATCH"])
def update_meal_item(item_id):
    """Aggiorna quantità e/o unità di misura di una riga pivot."""
    entry = MealFood.query.get_or_404(item_id)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Payload JSON non valido"}), 400

    quantity = entry.quantity
    unit_type = entry.unit_type

    if "quantity" in data:
        raw_qty = data.get("quantity")
        if isinstance(raw_qty, bool):
            return jsonify({"error": "Quantità non valida"}), 400
        try:
            quantity = float(raw_qty)
        except (TypeError, ValueError):
            return jsonify({"error": "La quantità deve essere un numero valido"}), 400
        if not math.isfinite(quantity) or quantity <= 0:
            return jsonify({"error": "La quantità deve essere un numero finito maggiore di 0"}), 400

    if "unit_type" in data:
        unit_type = str(data.get("unit_type", "")).strip()
        if unit_type not in ("g", "pz"):
            return jsonify({"error": "unit_type deve essere 'g' oppure 'pz'"}), 400

    if unit_type == "pz" and not entry.food.unit_weight_g:
        return jsonify({
            "error": f"L'alimento '{entry.food.name}' non ha un peso unitario impostato per il conteggio a pezzi"
        }), 400

    entry.quantity = quantity
    entry.unit_type = unit_type
    db.session.commit()
    return jsonify(entry.meal.to_dict())


@tabs_bp.route("/meal-items/<int:item_id>", methods=["DELETE"])
def remove_food_from_meal(item_id):
    """Rimuove una riga pivot da un pasto e restituisce il pasto aggiornato."""
    entry = MealFood.query.get_or_404(item_id)
    meal = entry.meal
    db.session.delete(entry)
    db.session.commit()
    return jsonify(meal.to_dict())


@tabs_bp.route("/meals/<int:meal_id>/items/reorder", methods=["PATCH"])
def reorder_meal_items(meal_id):
    """Aggiorna l'ordine degli alimenti di un pasto.

    Body JSON:
        item_ids: lista completa e ordinata degli ID delle righe pivot.
    """
    meal = Meal.query.get_or_404(meal_id)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Payload JSON non valido"}), 400

    item_map = {item.id: item for item in meal.items}
    ordered_ids, err = _validate_id_order(
        data.get("item_ids"), item_map.keys(), "item_ids"
    )
    if err:
        return err

    for idx, item_id in enumerate(ordered_ids):
        item_map[item_id].order_index = idx

    try:
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        return jsonify({"error": "Impossibile riordinare gli alimenti"}), 500

    db.session.refresh(meal)
    return jsonify(meal.to_dict())
