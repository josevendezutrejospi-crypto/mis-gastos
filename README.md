# MisGastos — Registro y Carpetas

Aplicación web progresiva (PWA) pensada para el celular que permite registrar gastos en 2 pasos y guardarlos organizados en carpetas y archivos en tu teléfono.

## Cómo usarla en tu teléfono
Abre la app aquí: **https://josevendezutrejospi-crypto.github.io/mis-gastos/**

- **Android (Chrome)**: toca el menú `⋮` → **Instalar aplicación** o **Agregar a la pantalla principal**.
- **iPhone (Safari)**: toca el botón **Compartir** → **Agregar a inicio**.

## Características
- **Flujo en 2 pasos**:
  1. Elige en qué vas a gastar (*Transporte*, *Comida*, *Mercado y Súper*, *Servicios y Hogar*, *Salud y Farmacia*, *Entretenimiento*, *Ropa y Calzado*, *Educación*, *Mascotas*, *Otros gastos*, o crea tus propias carpetas).
  2. Escribe o elige qué compraste, ingresa el monto (con botones rápidos y teclado numérico opcional) y guarda.
- **Carpetas organizadas**: revisa cada categoría con su total, compras guardadas y vista previa del archivo `gastos.txt`.
- **Archivos en tu teléfono**:
  - Descarga un archivo **`.ZIP`** real con una subcarpeta por categoría (`MisGastos/Transporte/gastos.txt`, `MisGastos/Comida/gastos.txt`, etc.), Excel `.csv` y respaldo `.json`.
  - Exporta/importa archivos `.txt`, `.csv` y `.json`.
  - Sincronización opcional con una carpeta real del dispositivo en navegadores compatibles.
- **Funciona sin conexión** gracias al Service Worker incluido y guarda tus datos localmente en tu teléfono.
