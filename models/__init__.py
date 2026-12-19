"""
FitRecipe — Esportazione centralizzata dei modelli.

Autore: Anis Ravera
Data: 19/12/2026
Versione: 1.0.7

Espone in un unico punto l'istanza ``db`` e tutte le entità del dominio,
così rotte e script possono importarle senza riferirsi ai singoli moduli.
"""

from models.database import db
from models.ingredients import Food
from models.tabs_pivot import (
    MAX_PLANS_PER_USER,
    DayPlan,
    Meal,
    MealFood,
    NutritionPlan,
)

__all__ = [
    "db",
    "Food",
    "NutritionPlan",
    "DayPlan",
    "Meal",
    "MealFood",
    "MAX_PLANS_PER_USER",
]
