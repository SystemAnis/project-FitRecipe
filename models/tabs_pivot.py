"""
FitRecipe — Modelli delle schede nutrizionali, dei giorni, dei pasti e delle righe pivot.

Autore: Anis Ravera
Data: 19/12/2026
Versione: 1.0.7

Gerarchia del dominio:
    NutritionPlan (scheda)
        └── DayPlan (giorno)
                └── Meal (pasto)
                        └── MealFood (alimento + quantità)

I totali dei macro vengono calcolati dal basso verso l'alto: ogni MealFood
calcola i propri macro, i pasti li sommano, i giorni sommano i pasti e la
scheda calcola la media calorica giornaliera.
"""

from models.database import db

MAX_PLANS_PER_USER = 4


class NutritionPlan(db.Model):
    """Scheda nutrizionale composta da uno o più giorni.

    Il limite ``MAX_PLANS_PER_USER`` viene applicato dalle rotte; in questa
    applicazione single-user il controllo è globale.
    """

    __tablename__ = "nutrition_plans"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    order_index = db.Column(db.Integer, nullable=False, default=0)

    # Eliminando la scheda vengono eliminati a cascata giorni, pasti e righe pivot.
    days = db.relationship(
        "DayPlan",
        back_populates="plan",
        order_by="DayPlan.order_index",
        cascade="all, delete-orphan",
    )

    @property
    def avg_kcal(self):
        """Calcola la media delle calorie giornaliere della scheda.

        Returns:
            int: media kcal/giorno, oppure 0 se la scheda non ha giorni.
        """
        if not self.days:
            return 0
        total = sum(day.total_macros["kcal"] for day in self.days)
        return round(total / len(self.days))

    def to_dict(self, include_details=False):
        """Serializza la scheda per le API.

        Args:
            include_details: se True include anche giorni, pasti e alimenti.

        Returns:
            dict: rappresentazione JSON-ready della scheda.
        """
        data = {
            "id": self.id,
            "name": self.name,
            "order_index": self.order_index,
            "avg_kcal": self.avg_kcal,
            "days_count": len(self.days),
        }
        if include_details:
            data["days"] = [day.to_dict() for day in self.days]
        return data


class DayPlan(db.Model):
    """Giorno appartenente a una scheda nutrizionale."""

    __tablename__ = "day_plans"

    id = db.Column(db.Integer, primary_key=True)
    plan_id = db.Column(db.Integer, db.ForeignKey("nutrition_plans.id"), nullable=False)
    name = db.Column(db.String(80), nullable=False)
    order_index = db.Column(db.Integer, nullable=False, default=0)

    plan = db.relationship("NutritionPlan", back_populates="days")
    # Eliminando il giorno vengono eliminati anche i suoi pasti e le righe pivot.
    meals = db.relationship(
        "Meal",
        back_populates="day",
        order_by="Meal.order_index",
        cascade="all, delete-orphan",
    )

    @property
    def total_macros(self):
        """Somma i macro di tutti i pasti del giorno.

        Returns:
            dict: totali di kcal, proteine, carboidrati e grassi.
        """
        return {
            "kcal": round(sum(m.total_macros["kcal"] for m in self.meals)),
            "protein": round(sum(m.total_macros["protein"] for m in self.meals), 1),
            "carbs": round(sum(m.total_macros["carbs"] for m in self.meals), 1),
            "fats": round(sum(m.total_macros["fats"] for m in self.meals), 1),
        }

    def to_dict(self):
        """Serializza il giorno con i suoi pasti e i totali macro."""
        return {
            "id": self.id,
            "plan_id": self.plan_id,
            "name": self.name,
            "order_index": self.order_index,
            "total_macros": self.total_macros,
            "meals": [meal.to_dict() for meal in self.meals],
        }


class Meal(db.Model):
    """Pasto appartenente a un giorno (es. Colazione, Pranzo, Cena)."""

    __tablename__ = "meals"

    id = db.Column(db.Integer, primary_key=True)
    day_id = db.Column(db.Integer, db.ForeignKey("day_plans.id"), nullable=False)
    name = db.Column(db.String(80), nullable=False)
    order_index = db.Column(db.Integer, nullable=False, default=0)

    day = db.relationship("DayPlan", back_populates="meals")
    # Eliminando il pasto vengono eliminate anche le righe pivot dei suoi alimenti.
    items = db.relationship(
        "MealFood",
        back_populates="meal",
        order_by="MealFood.order_index, MealFood.id",
        cascade="all, delete-orphan",
    )

    @property
    def total_macros(self):
        """Somma i macro di tutti gli alimenti inseriti nel pasto.

        Returns:
            dict: totali di kcal, proteine, carboidrati e grassi.
        """
        return {
            "kcal": round(sum(item.macros["kcal"] for item in self.items)),
            "protein": round(sum(item.macros["protein"] for item in self.items), 1),
            "carbs": round(sum(item.macros["carbs"] for item in self.items), 1),
            "fats": round(sum(item.macros["fats"] for item in self.items), 1),
        }

    def to_dict(self):
        """Serializza il pasto con i suoi alimenti e i totali macro."""
        return {
            "id": self.id,
            "day_id": self.day_id,
            "name": self.name,
            "order_index": self.order_index,
            "total_macros": self.total_macros,
            "items": [item.to_dict() for item in self.items],
        }


class MealFood(db.Model):
    """Tabella pivot tra Meal e Food con quantità e unità ('g' o 'pz').

    La quantità viene salvata nel formato scelto dall'utente; la conversione
    in grammi avviene tramite ``effective_grams`` quando servono i macro.
    ``order_index`` definisce l'ordine di visualizzazione nel pasto.
    """

    __tablename__ = "meal_foods"

    id = db.Column(db.Integer, primary_key=True)
    meal_id = db.Column(db.Integer, db.ForeignKey("meals.id"), nullable=False)
    food_id = db.Column(db.Integer, db.ForeignKey("foods.id"), nullable=False)
    quantity = db.Column(db.Float, nullable=False)
    unit_type = db.Column(db.String(10), nullable=False, default="g")  # "g" oppure "pz"
    order_index = db.Column(db.Integer, nullable=False, default=0)

    # Coerenza dei dati anche per inserimenti diretti nel database.
    __table_args__ = (
        db.CheckConstraint("quantity > 0", name="ck_meal_foods_quantity_positive"),
        db.CheckConstraint("unit_type IN ('g', 'pz')", name="ck_meal_foods_unit_type"),
    )

    meal = db.relationship("Meal", back_populates="items")
    food = db.relationship("Food", back_populates="meal_entries")

    @property
    def effective_grams(self):
        """Converte la quantità nella quantità effettiva in grammi.

        Returns:
            float: grammi effettivi (quantity * unit_weight_g per i pezzi).

        Raises:
            ValueError: se l'unità è "pz" ma l'alimento non ha un peso unitario.
        """
        if self.unit_type == "pz":
            if not self.food.unit_weight_g:
                raise ValueError(
                    f"L'alimento '{self.food.name}' non ha un peso unitario impostato"
                )
            return self.quantity * self.food.unit_weight_g
        return self.quantity

    @property
    def macros(self):
        """Calcola i macro della riga pivot in base ai grammi effettivi.

        Returns:
            dict: kcal, proteine, carboidrati e grassi della quantità inserita.
        """
        factor = self.effective_grams / 100.0
        return {
            "kcal": round(self.food.effective_kcal_100g * factor),
            "protein": round(self.food.protein_100g * factor, 1),
            "carbs": round(self.food.carbs_100g * factor, 1),
            "fats": round(self.food.fats_100g * factor, 1),
        }

    def to_dict(self):
        """Serializza la riga pivot con alimento, grammi effettivi e macro."""
        return {
            "id": self.id,
            "food_id": self.food_id,
            "food_name": self.food.name,
            "quantity": self.quantity,
            "unit_type": self.unit_type,
            "effective_grams": round(self.effective_grams, 1),
            "macros": self.macros,
            "order_index": self.order_index,
        }
