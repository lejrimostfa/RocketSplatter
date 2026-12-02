# Turnaround sheet prompts for the village NPCs, same template as the mayor
# (assets/generated/mayor/concept_prompt.txt). Writes <asset>/concept_prompt.txt
# and prints the asset names and heights. Run: python3 npc_prompts.py
import os

HERE = os.path.dirname(os.path.abspath(__file__))

HEAD = ("Character turnaround sheet of {who}. Exactly four full-body views in one row, left to right: "
        "front, left side, back, right side. Same character, same scale, same height, feet on one baseline. ")
BIPED = ("A-pose in every view: arms straight, about 40 degrees out from the body, well clear of the torso, "
         "legs slightly apart, feet parallel and flat. In the side views the arms hang in that same A-pose and "
         "never point at the camera. EMPTY HANDS: nothing held, no bag, no phone. Bare hands, relaxed, fingers "
         "together, thumb apart. ")
DOG = ("Standing square on all four legs in every view, head up and level, tail relaxed and clear of the "
       "legs, mouth closed, legs straight and slightly apart so each one reads on its own. ")
TAIL = ("Realistic game character, clean readable matte fabric, flat even colours with no painted shadows, "
        "no dirt, no logos, no text or lettering anywhere on the clothes. Even spacing with clear empty "
        "background between the views, never touching the next view. Plain flat light grey background, soft "
        "even studio lighting, no cast shadows, no floor, no text, no labels, no borders, no extra panels.")

# asset: (height m, kind, who, body and clothes)
NPCS = {
    "neighbour": (1.63, "biped", "a retired woman who lives in a small modern French village",
        "Realistic adult proportions, woman in her mid sixties, medium build, 1.63 m, short curly grey hair. "
        "A faded floral blouse, a dark green gardening apron tied at the waist, beige cotton trousers, green "
        "rubber garden boots, plain light gardening gloves on both hands. "),
    "oldman": (1.70, "biped", "an old man of a small modern French village",
        "Realistic adult proportions, man in his early eighties, thin, a slight stoop, 1.70 m, white hair, "
        "white moustache, a flat tweed cap. A brown wool cardigan over a checked shirt, dark brown corduroy "
        "trousers, worn black leather shoes. "),
    "postman": (1.78, "biped", "a village postman in modern France",
        "Realistic adult proportions, man in his early thirties, athletic, 1.78 m, short dark brown hair, "
        "short beard. A plain yellow short-sleeved polo shirt, navy blue cargo trousers, a navy fleece "
        "vest open over the polo, black trainers, no bag, no badge. "),
    "policeman": (1.80, "biped", "a municipal police officer of a small modern French town",
        "Realistic adult proportions, man in his forties, solid build, 1.80 m, very short black hair, clean "
        "shaven, a navy blue peaked cap. A navy blue uniform shirt with epaulettes, a plain black utility belt "
        "with closed pouches and no weapon, navy blue trousers, black boots, no badge, no lettering. "),
    "kid": (1.30, "biped", "a nine year old boy from a small modern French village",
        "Realistic child proportions, boy of nine, slim, 1.30 m, messy light brown hair. A red t-shirt, a "
        "blue denim shorts with a little dust on the knees, white socks, worn white and blue trainers. "),
    "jogger": (1.70, "biped", "a woman out jogging in a small modern French village",
        "Realistic adult proportions, woman in her early thirties, fit, 1.70 m, dark blonde hair in a high "
        "ponytail. A teal running t-shirt, black running leggings to the ankle, grey running shoes with white "
        "soles, a plain black sports watch. "),
    "shopper": (1.66, "biped", "a woman doing her shopping in a modern French supermarket",
        "Realistic adult proportions, woman in her mid forties, medium build, 1.66 m, shoulder length dark "
        "brown hair. A beige trench coat open over a light blue sweater, dark jeans, brown ankle boots. "),
    "clerk": (1.82, "biped", "a young shelf stocker of a modern French supermarket",
        "Realistic adult proportions, man in his mid twenties, lanky, 1.82 m, short black curly hair. A plain "
        "green polo shirt, a dark grey work apron with a front pocket, black work trousers, black safety "
        "trainers. "),
    "socialite": (1.78, "biped", "a glamorous fashion model on a sunny street, in a modern realistic crime-game style",
        "Realistic adult proportions, woman in her late twenties, curvy hourglass figure, tall, 1.78 m with her heels, "
        "long glossy dark brown hair in loose waves over her shoulders, tanned skin, red lipstick, large expensive "
        "black designer sunglasses on her face. A fitted knee-length emerald green satin dress with thin straps, "
        "gold hoop earrings, a thin gold bracelet, nude patent leather stiletto high heels. "),
    "dog": (0.65, "dog", "a guard dog, an adult German shepherd",
        "Realistic proportions, a large adult German shepherd, 0.65 m at the shoulder, classic black and tan "
        "coat, black saddle and muzzle, upright ears, a plain brown leather collar. "),
}

if __name__ == "__main__":
    for name, (h, kind, who, body) in NPCS.items():
        os.makedirs(f"{HERE}/{name}", exist_ok=True)
        text = HEAD.format(who=who) + body + (BIPED if kind == "biped" else DOG) + TAIL
        if kind == "dog":
            text = text.replace("Realistic game character, clean readable matte fabric", "Realistic game animal, clean readable fur")
        open(f"{HERE}/{name}/concept_prompt.txt", "w").write(text)
        print(name, h, kind)
