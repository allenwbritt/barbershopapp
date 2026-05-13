"""Static plan / pricing constants."""

RELOAD_BONUSES = [
    {"amount_cents": 5000, "bonus_cents": 0, "label": "$50"},
    {"amount_cents": 10000, "bonus_cents": 1000, "label": "$100 → $110"},
    {"amount_cents": 25000, "bonus_cents": 3500, "label": "$250 → $285"},
    {"amount_cents": 50000, "bonus_cents": 10000, "label": "$500 → $600"},
]

MEMBERSHIP_PLANS = [
    {
        "tier": "Gentleman",
        "monthly_cents": 4900,
        "perks": ["1 haircut/month", "5% wallet reload bonus", "Standard booking"],
        "accent": "#8A8A8E",
    },
    {
        "tier": "Executive",
        "monthly_cents": 9900,
        "perks": ["2 haircuts/month", "10% wallet reload bonus", "Priority booking", "Beard trim included"],
        "accent": "#D4AF37",
    },
    {
        "tier": "Black Tie",
        "monthly_cents": 19900,
        "perks": ["Unlimited haircuts", "15% wallet bonus", "Premium time slots", "Hot towel + facial"],
        "accent": "#FCF6BA",
    },
    {
        "tier": "Founders Club",
        "monthly_cents": 49900,
        "perks": ["Everything in Black Tie", "Personal barber concierge", "Early access to events", "Lifetime status"],
        "accent": "#B38728",
    },
]
