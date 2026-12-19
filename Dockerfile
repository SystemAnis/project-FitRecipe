# FitRecipe — Immagine Docker del backend Flask.
#
# Autore: Anis Ravera
# Data: 19/12/2026
# Versione: 1.0.7

# Immagine ufficiale Python 3.11 su Debian minimale.
FROM python:3.11-slim

# Cartella di lavoro all'interno del container.
WORKDIR /app

# Installa le dipendenze Python senza salvare la cache di pip.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copia il codice del progetto nel container.
COPY . .

# Porta esposta dal server Flask.
EXPOSE 5000

# Avvia l'applicazione tramite la factory create_app.
CMD ["flask", "--app", "main:create_app", "run", "--host=0.0.0.0", "--port=5000"]
