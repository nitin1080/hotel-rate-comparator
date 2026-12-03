"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DUMMY_HOTEL_INVENTORY = void 0;
exports.calculateNights = calculateNights;
exports.getDummyHotelsForCity = getDummyHotelsForCity;
exports.getAvailableCities = getAvailableCities;
/**
 * Node.js dummy dataset for testing Supplier A and Supplier B hotel inventories
 * across multiple cities and price comparison edge cases.
 */
exports.DUMMY_HOTEL_INVENTORY = [
    {
        city: 'New York',
        country: 'USA',
        supplierA: [
            { hotelId: 'ny-a-101', name: 'The Manhattan Grand', price: 245 },
            { hotelId: 'ny-a-102', name: 'Hudson Boutique Suites', price: 189 },
            { hotelId: 'ny-a-103', name: 'Central Park View Inn', price: 215 },
        ],
        supplierB: [
            { hotelId: 'ny-b-201', name: 'The Manhattan Grand', price: 230 },
            { hotelId: 'ny-b-202', name: 'SoHo Urban Lofts', price: 175 },
            { hotelId: 'ny-b-203', name: 'Midtown Express Hotel', price: 199 },
        ],
    },
    {
        city: 'London',
        country: 'UK',
        supplierA: [
            { hotelId: 'lon-a-101', name: 'Kensington Royal Hotel', price: 162 },
            { hotelId: 'lon-a-102', name: 'Thames Riverside Lodge', price: 195 },
            { hotelId: 'lon-a-103', name: 'Covent Garden Stay', price: 210 },
        ],
        supplierB: [
            { hotelId: 'lon-b-201', name: 'Kensington Royal Hotel', price: 178 },
            { hotelId: 'lon-b-202', name: 'Soho Townhouse', price: 184 },
            { hotelId: 'lon-b-203', name: 'Westminster Comfort Inn', price: 169 },
        ],
    },
    {
        city: 'Paris',
        country: 'France',
        supplierA: [
            { hotelId: 'par-a-101', name: 'Hotel Lumiere Eiffel', price: 205 },
            { hotelId: 'par-a-102', name: 'Le Marais Courtyard', price: 180 },
        ],
        supplierB: [
            { hotelId: 'par-b-201', name: 'Hotel Lumiere Eiffel', price: 198 },
            { hotelId: 'par-b-202', name: 'Le Marais Courtyard', price: 180 },
            { hotelId: 'par-b-203', name: 'Montmartre Charm Hotel', price: 185 },
        ],
    },
    {
        city: 'Tokyo',
        country: 'Japan',
        supplierA: [
            { hotelId: 'tyo-a-101', name: 'Shinjuku Horizon Hotel', price: 142 },
            { hotelId: 'tyo-a-102', name: 'Ginza Sakura Suites', price: 220 },
        ],
        supplierB: [
            { hotelId: 'tyo-b-201', name: 'Shibuya Crossing Stay', price: 155 },
            { hotelId: 'tyo-b-202', name: 'Asakusa Ryokan Inn', price: 138 },
        ],
    },
    {
        city: 'Mumbai',
        country: 'India',
        supplierA: [
            { hotelId: 'bom-a-101', name: 'Marine Drive Heritage', price: 118 },
            { hotelId: 'bom-a-102', name: 'Bandra Bay Residency', price: 96 },
        ],
        supplierB: [
            { hotelId: 'bom-b-201', name: 'Colaba Seafront Suites', price: 124 },
            { hotelId: 'bom-b-202', name: 'Juhu Palms Hotel', price: 105 },
        ],
    },
    {
        city: 'San Francisco',
        country: 'USA',
        supplierA: [
            { hotelId: 'sfo-a-101', name: 'Union Square Boutique', price: 210 },
            { hotelId: 'sfo-a-102', name: 'Bay Bridge Inn', price: 165 },
        ],
        supplierB: [
            { hotelId: 'sfo-b-201', name: 'Fisherman Wharf Lodge', price: 172 },
            { hotelId: 'sfo-b-202', name: 'Nob Hill Classic', price: 225 },
        ],
    },
];
/**
 * Calculates the number of nights between checkIn and checkOut (minimum 1)
 * and adjusts per-night dummy rates slightly or returns total/nightly rate.
 * Keeping prices clean nightly/stay rates makes comparisons transparent.
 */
function calculateNights(checkIn, checkOut) {
    const start = new Date(checkIn);
    const end = new Date(checkOut);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return 1;
    }
    const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 1;
}
function getDummyHotelsForCity(city, supplier, checkIn, checkOut) {
    const normalized = city.trim().toLowerCase();
    const entry = exports.DUMMY_HOTEL_INVENTORY.find((item) => item.city.toLowerCase() === normalized);
    if (!entry) {
        return [];
    }
    const baseHotels = supplier === 'A' ? entry.supplierA : entry.supplierB;
    const nights = checkIn && checkOut ? calculateNights(checkIn, checkOut) : 1;
    return baseHotels.map((hotel) => ({
        hotelId: hotel.hotelId,
        name: hotel.name,
        price: Math.round(hotel.price * nights * 100) / 100,
    }));
}
function getAvailableCities() {
    return exports.DUMMY_HOTEL_INVENTORY.map(({ city, country }) => ({ city, country }));
}
//# sourceMappingURL=dummyHotels.js.map