<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Clinic identity printed on billing documents
    |--------------------------------------------------------------------------
    |
    | Defaults match the details shown in the public site footer. Override
    | any value via .env (CLINIC_NAME, CLINIC_ADDRESS, CLINIC_PHONE,
    | CLINIC_EMAIL) without touching code.
    |
    */

    'name' => env('CLINIC_NAME', 'Dental Horizone'),

    'address' => env('CLINIC_ADDRESS', 'Magsaysay St., Brgy. Miputak, Dipolog City'),

    'phone' => env('CLINIC_PHONE', '0955 176 1691'),

    'email' => env('CLINIC_EMAIL'),

];
