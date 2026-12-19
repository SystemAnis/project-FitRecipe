"""
FitRecipe — Script di popolamento iniziale del database.

Autore: Anis Ravera
Data: 19/12/2026
Versione: 1.0.7

Crea gli alimenti di base e una scheda demo con giorni, pasti e quantità.
Lo script è idempotente: se i dati esistono già non li duplica.

Uso:
    python scripts/db_population.py
"""

import os
import sys

# Rende importabili i pacchetti del progetto anche lanciando:
#   python scripts/db_population.py
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from main import create_app
from models import DayPlan, Food, Meal, MealFood, NutritionPlan, db


def popola_database():
    """Inserisce alimenti e scheda demo se il database è vuoto.

    La funzione crea un'app Flask per avere un application context valido,
    poi esegue i controlli di presenza prima di inserire i dati.
    """
    app = create_app()

    with app.app_context():
        db.create_all()

        # Inserisce gli alimenti base solo se il catalogo è vuoto.
        if Food.query.count() == 0:
            alimenti = [
                Food(
                    name="Avena Istantanea",
                    protein_100g=13.0,
                    carbs_100g=59.0,
                    fats_100g=7.0,
                    kcal_100g=370.0,
                ),
                Food(
                    name="Proteine Whey",
                    protein_100g=82.0,
                    carbs_100g=4.0,
                    fats_100g=7.5,
                    kcal_100g=412.0,
                ),
                Food(
                    name="Yogurt Greco 0%",
                    protein_100g=10.3,
                    carbs_100g=4.0,
                    fats_100g=0.0,
                    kcal_100g=57.0,
                ),
                Food(
                    name="Banana",
                    protein_100g=1.1,
                    carbs_100g=22.8,
                    fats_100g=0.3,
                    kcal_100g=89.0,
                    unit_weight_g=120.0,
                ),
                Food(
                    name="Uovo intero",
                    protein_100g=12.6,
                    carbs_100g=0.7,
                    fats_100g=9.5,
                    kcal_100g=143.0,
                    unit_weight_g=60.0,
                ),
            ]
            db.session.add_all(alimenti)
            db.session.commit()
            print(f"Inseriti {len(alimenti)} alimenti.")

        # Crea la scheda demo solo se non esistono già schede.
        if NutritionPlan.query.count() == 0:
            whey = Food.query.filter_by(name="Proteine Whey").first()
            avena = Food.query.filter_by(name="Avena Istantanea").first()
            yogurt = Food.query.filter_by(name="Yogurt Greco 0%").first()
            banana = Food.query.filter_by(name="Banana").first()
            uovo = Food.query.filter_by(name="Uovo intero").first()

            if not all([whey, avena, yogurt, banana, uovo]):
                raise RuntimeError(
                    "Alimenti base mancanti: impossibile creare la scheda demo."
                )

            piano = NutritionPlan(name="Colazione Ricomposizione", order_index=0)
            giorno = DayPlan(name="Giorno 1", order_index=0, plan=piano)

            # Colazione: tre alimenti in grammi e una banana conteggiata a pezzi.
            colazione = Meal(name="Colazione", order_index=0, day=giorno)
            colazione.items.extend([
                MealFood(food=whey, quantity=40, unit_type="g", order_index=0),
                MealFood(food=avena, quantity=60, unit_type="g", order_index=1),
                MealFood(food=yogurt, quantity=150, unit_type="g", order_index=2),
                MealFood(food=banana, quantity=1, unit_type="pz", order_index=3),
            ])

            # Spuntino: due uova conteggiate a pezzi tramite unit_weight_g.
            spuntino = Meal(name="Spuntino", order_index=1, day=giorno)
            spuntino.items.append(
                MealFood(food=uovo, quantity=2, unit_type="pz", order_index=0)
            )

            db.session.add(piano)
            db.session.commit()
            print("Scheda demo 'Colazione Ricomposizione' creata.")

        print("Popolamento completato.")


if __name__ == "__main__":
    popola_database()
