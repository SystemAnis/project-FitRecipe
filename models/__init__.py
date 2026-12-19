"""Pacchetto dei modelli SQLAlchemy di FitRecipe.

Espone in un unico punto l'istanza ``db`` e tutte le entità del dominio,
così rotte e script possono importarle senza riferirsi ai singoli moduli.
"""

from models.database import db
from models.ingredients import Food
from models.tabs_pivot import NutritionPlan, DayPlan, Meal, MealFood, MAX_PLANS_PER_USER

__all__ = [
    "db",
    "Food",
    "NutritionPlan",
    "DayPlan",
    "Meal",
    "MealFood",
    "MAX_PLANS_PER_USER",
]
