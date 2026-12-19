"""
FitRecipe — Modello degli alimenti e dei relativi valori nutrizionali.

Autore: Anis Ravera
Data: 19/12/2026
Versione: 1.0.7

Ogni alimento memorizza i macronutrienti per 100 grammi. Il valore calorico
può essere fornito manualmente oppure calcolato automaticamente con i
coefficienti di Atwater (4 kcal/g per proteine e carboidrati, 9 kcal/g per i grassi).
"""

from models.database import db


class Food(db.Model):
    """Alimento del catalogo personale.

    Attributi principali:
        name: nome univoco dell'alimento.
        protein_100g, carbs_100g, fats_100g: grammi di macro per 100 g.
        kcal_100g: calorie per 100 g; se assenti vengono calcolate.
        unit_weight_g: peso di un singolo pezzo, usato per la modalità "pz".
        image_filename: nome del file immagine salvato nella cartella upload.
    """

    __tablename__ = "foods"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False, unique=True)
    protein_100g = db.Column(db.Float, nullable=False, default=0.0)
    carbs_100g = db.Column(db.Float, nullable=False, default=0.0)
    fats_100g = db.Column(db.Float, nullable=False, default=0.0)
    kcal_100g = db.Column(db.Float, nullable=True)
    unit_weight_g = db.Column(db.Float, nullable=True)  # Es. 60 g per 1 uovo
    image_filename = db.Column(db.String(255), nullable=True)

    # Vincoli a livello database: evitano valori non validi anche su inserimenti diretti.
    __table_args__ = (
        db.CheckConstraint("protein_100g >= 0", name="ck_foods_protein_non_negative"),
        db.CheckConstraint("carbs_100g >= 0", name="ck_foods_carbs_non_negative"),
        db.CheckConstraint("fats_100g >= 0", name="ck_foods_fats_non_negative"),
        db.CheckConstraint(
            "kcal_100g IS NULL OR kcal_100g >= 0",
            name="ck_foods_kcal_non_negative",
        ),
        db.CheckConstraint(
            "unit_weight_g IS NULL OR unit_weight_g > 0",
            name="ck_foods_unit_weight_positive",
        ),
    )

    # Relazione uno-a-molti verso le righe pivot che usano questo alimento.
    meal_entries = db.relationship(
        "MealFood",
        back_populates="food",
        cascade="all, delete-orphan",
    )

    @property
    def effective_kcal_100g(self):
        """Restituisce le kcal per 100 g, calcolandole se non sono state inserite.

        Returns:
            float: calorie per 100 grammi arrotondate a una cifra decimale.
        """
        if self.kcal_100g is not None:
            return round(self.kcal_100g, 1)
        return round(
            self.protein_100g * 4 + self.carbs_100g * 4 + self.fats_100g * 9,
            1,
        )

    def to_dict(self):
        """Serializza l'alimento per le risposte JSON delle API.

        Returns:
            dict: dati dell'alimento, incluse le kcal effettive e l'URL dell'immagine.
        """
        return {
            "id": self.id,
            "name": self.name,
            "protein_100g": self.protein_100g,
            "carbs_100g": self.carbs_100g,
            "fats_100g": self.fats_100g,
            "kcal_100g": self.effective_kcal_100g,
            "unit_weight_g": self.unit_weight_g,
            # URL pubblico usato dal tag <img> del frontend, se la foto esiste.
            "image_url": (
                f"/static/uploads/foods/{self.image_filename}"
                if self.image_filename
                else None
            ),
        }
