# Dashboard: negro profundo opcional

Preferencia visual local (localStorage `ctg-dashboard-theme` = `deep`), sin servidor ni migración. Se activa en `/dashboard/preferencias`. `DashboardThemeSync` (layout del dashboard) pone `data-dash-theme="deep"` en `<html>` solo dentro del dashboard y lo quita al salir. El diseño por defecto no cambia. Los overrides viven en `globals.css` y en los módulos `AreaPage`, `AreaVisual` y `DashboardVisual`; solo tocan fondos y superficies (acento por área, textos y contraste se conservan).
