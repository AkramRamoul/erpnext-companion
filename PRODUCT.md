# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

Staff of the Demo Clinic group (two companies in one ERPNext: "Demo Clinic" and "Demo Clinic Annex"), using the app on Android phones during the working day. They look up items and stock, check and create sales orders for patients, look up customers (patients), and check how sales are going. The app is an internal tool for this clinic, not a product sold to other businesses.

Not yet confirmed: which roles use it most (reception, billing, pharmacy, managers) and whether they share devices.

## Product Purpose

A phone companion to the clinic's ERPNext (v13), so staff can do common lookups and order work without the desk interface. Success means a staff member can answer "do we have it, what does it cost, what's this patient's order, how are we doing" in seconds, and create a correct sales order without going to a computer.

## Operating Context

- ERPNext v13 with the clinic's custom app. Sales Orders are tied to patient appointments, departments (e.g. Urgences) and modes of payment; custom required fields may affect orders created from the app.
- Scale: thousands of items (medicines, consumables, lab reagents, services), thousands of customers who are mostly patients (names, often no phone), many sales orders, dozens of warehouses (pharmacy, labs, wards, consultation rooms).
- Currency DZD. Item and customer names are mostly in French and uppercase.
- Sign-in with ERPNext email/username and password (session), or an API key.

## Capabilities and Constraints

- Built with Ionic + Angular, packaged for Android with Capacitor.
- Screens: Home dashboard, Items (search, category filter, detail with stock per warehouse), Sales Orders (list, detail, submit/cancel/delete draft, create new with customer and item pickers), Customers (list, detail), barcode scan, Settings (company, theme, sign out).
- Interface language: English for now. French is the language of the underlying data.
- Data reads can be slow (several seconds for some lists), so loading states are part of normal use.

## Evidence on Hand

- Real data in the clinic's ERPNext; no product imagery. Most items have no image.
- No logo or brand assets for the app exist in the repository.

## Product Principles

- Answer the question in the first screen: stock, price, status and totals before anything else.
- Never surprise the ERP: anything that writes to ERPNext is explicit, confirmed, and reversible where ERPNext allows it.
- Built for a working day: fast to scan, legible with long uppercase French names, calm under slow responses.
- One clinic, two companies: always make clear which company the numbers belong to.
