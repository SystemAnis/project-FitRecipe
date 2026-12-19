"""Rotte API per schede nutrizionali, giorni, pasti e righe pivot.

Il blueprint è montato su ``/api`` e gestisce l'intera gerarchia:
    /api/plans
    /api/plans/<id>/days
    /api/days/<id>/meals
    /api/meals/<id>/items
"""

import math

from flask import Blueprint, jsonify, request

from models import (
    DayPlan,
    Food,
    MAX_PLANS_PER_USER,
    Meal,
    MealFood,
    NutritionPlan,
    db,
)

tabs_bp = Blueprint("tabs", __name__, url_prefix="/api")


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


# --- ENDPOINT PER LE SCHEDE NUTRIZIONALI (MAX 4) ---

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

    plan = NutritionPlan(name=name, order_index=plans_count)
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


# --- GIORNI E PASTI ---

@tabs_bp.route("/plans/<int:plan_id>/days", methods=["POST"])
def add_day(plan_id):
    """Aggiunge un giorno alla scheda indicata."""
    plan = NutritionPlan.query.get_or_404(plan_id)
    data = json_body()
    name = clean_name(data.get("name")) or f"Giorno {len(plan.days) + 1}"

    day = DayPlan(plan_id=plan.id, name=name, order_index=len(plan.days))
    db.session.add(day)
    db.session.commit()
    return jsonify(day.to_dict()), 201


@tabs_bp.route("/days/<int:day_id>", methods=["DELETE"])
def delete_day(day_id):
    """Elimina un giorno e, a cascata, i suoi pasti e le righe pivot."""
    day = DayPlan.query.get_or_404(day_id)
    db.session.delete(day)
    db.session.commit()
    return jsonify({"message": "Giorno eliminato"})


@tabs_bp.route("/days/<int:day_id>/meals", methods=["POST"])
def add_meal(day_id):
    """Aggiunge un pasto al giorno indicato."""
    day = DayPlan.query.get_or_404(day_id)
    data = json_body()
    name = clean_name(data.get("name"))
    if not name:
        return jsonify({"error": "Il nome del pasto è obbligatorio"}), 400

    meal = Meal(day_id=day.id, name=name, order_index=len(day.meals))
    db.session.add(meal)
    db.session.commit()
    return jsonify(meal.to_dict()), 201


@tabs_bp.route("/meals/<int:meal_id>", methods=["DELETE"])
def delete_meal(meal_id):
    """Elimina un pasto e, a cascata, le righe pivot dei suoi alimenti."""
    meal = Meal.query.get_or_404(meal_id)
    db.session.delete(meal)
    db.session.commit()
    return jsonify({"message": "Pasto eliminato"})


# --- TABELLA PIVOT (Alimenti dentro un pasto) ---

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

    entry = MealFood(meal_id=meal.id, food_id=food.id, quantity=quantity, unit_type=unit_type)
    db.session.add(entry)
    db.session.commit()
    return jsonify(meal.to_dict()), 201


@tabs_bp.route("/meal-items/<int:item_id>", methods=["DELETE"])
def remove_food_from_meal(item_id):
    """Rimuove una riga pivot da un pasto e restituisce il pasto aggiornato."""
    entry = MealFood.query.get_or_404(item_id)
    meal = entry.meal
    db.session.delete(entry)
    db.session.commit()
    return jsonify(meal.to_dict())
