"""User ki chhoti baatein aur rokne ke ishare: bolne se pehle samajhna.

Stonic bol raha ho to user ke chhote alfaaz ("haan", "hmm", "acha", "ruko")
hold.py ke zariye alag tareeqe se samjhe jate hain:
  - rokne / fori floor lene ki baat ("stop", "ruko", "bas karo", "suno") -> foran ruko
  - sunne ka ishara / haami ("hmm", "ok", "haan", "achha", "theek hai") -> wahin se jaari
  - kaam ke beech chhota jawab -> screen ka kaam nahi rukta (`is_backchannel`)
"""

from __future__ import annotations

import re

_SOFT = r"(?:please|plz|bas|ok|okay|arey|are|yaar|abhi|now|stonic|arial|जरा|ज़रा|बस|अभी|प्लीज़|प्लीज)"
_STOP = (
    r"stop(?:\s+(?:it|that|now|everything))?|cancel(?:\s+(?:it|that))?|ruk(?:o|iye|iyega)?(?:\s+ja(?:o|iye)?)?|ruk\s+ja"
    r"|bas\s+kar(?:o|do)?|rehne\s+d(?:o|e|ijiye)|chhor(?:o|\s+do)|band\s+kar(?:o|do)?"
    r"|रुको|रुकिए|रुक\s*जाओ|रुक\s*जा|बस\s*करो|रहने\s*दो|छोड़ो|छोड़\s*दो|बंद\s*करो|स्टॉप|कैंसल"
)
_STOP_PHRASE = re.compile(rf"^\W*(?:{_SOFT}\W+)*(?:{_STOP})(?:\W+{_SOFT})*\W*$", re.IGNORECASE)


def is_stop_request(text: str) -> bool:
    """Poora jumla sirf kaam / bolna rokne ki darkhwast hai."""
    return bool(_STOP_PHRASE.fullmatch(str(text or "").strip()))


# Kaam ke dauran chhoti si "haan / theek / achha": ye hukm nahi, sirf sunne ka
# ishara hai. Is par screen ka kaam nahi rukta.
_NOD = r"(?:ok(?:ay)?|hmm+|hm+|a+c+hh?a+|theek(?:\s+hai)?|thik(?:\s+hai)?|ha+n|ji|yes|yeah|yep|right|good|nice|great|wah|shabash|अच्छा|ठीक(?:\s+है)?|हाँ|हां|जी)"
_NOD_PHRASE = re.compile(rf"^\W*{_NOD}(?:\W+{_NOD}){{0,2}}\W*$", re.IGNORECASE)


def is_backchannel(text: str) -> bool:
    """Chhota sunne ka ishara (haan / ok / hmm): kaam nahi rukta."""
    return bool(_NOD_PHRASE.fullmatch(str(text or "").strip()))


_SOUNDS = frozenset(
    """
    hmm hm mm mmm mhm uh um umm er ah aah oh ooh eh huh
    हम्म हूँ हूं
    ہمم ہوں
    """.split()
)
_ACKS = frozenset(
    """
    ok okay k ha haa haan han ji jee yes yeah yep yup right
    good nice great wow wah shabash achha acha accha achcha theek thik sahi bilkul
    अच्छा ठीक हाँ हां जी सही बिल्कुल ओके
    اچھا ٹھیک ہاں ہا جی صحیح بالکل اوکے
    """.split()
)
_PARTICLES = frozenset("hai है ہے".split())
_LISTENING = _SOUNDS | _ACKS | _PARTICLES

_URGENT = frozenset(
    """
    stop wait ruko ruk rukiye rukiyega thehro thehriye suno suniye listen hello hold cancel excuse
    minute second sec stonic arial bas chup khamosh enough quiet silence shh shhh
    रुको रुकिए ठहरो सुनो सुनिए स्टॉप हेलो मिनट सेकंड बस चुप ख़ामोश खामोश
    رکو رکیے ٹھہرو سنو سنیے اسٹاپ ہیلو منٹ سیکنڈ بس چپ خاموش
    """.split()
)

_EDGES = '"\'`.,!?;:()[]{}<>…—–-/\\|*~_#@&+=%^$؟،؛۔।॥“”‘’«»¿¡'
_SPLIT = re.compile(r"[\s\-—–]+")


def spoken_words(text: str) -> list[str]:
    """Alfaaz ko alag karke chhote harfon mein, har taraf ke nishanaat hata kar."""
    words: list[str] = []
    for token in _SPLIT.split(str(text or "")):
        word = token.strip(_EDGES).lower()
        if any(char.isalnum() for char in word):
            words.append(word)
    return words


def real_words(text: str) -> list[str]:
    """Asli baat ke alfaaz — sunne ki aawazein aur haami chhor kar."""
    return [word for word in spoken_words(text) if word not in _LISTENING]


def ack_words(text: str) -> list[str]:
    """Sirf haami / iqrar wale alfaaz ("ok", "haan", "achha"...)."""
    return [word for word in spoken_words(text) if word in _ACKS]


def is_listening_sound(text: str) -> bool:
    """Kya sirf 1-4 sunne ki aawazein / haami hain aur koi asli lafz nahi?"""
    words = spoken_words(text)
    return bool(words) and len(words) <= 4 and not real_words(text)


def wants_floor(text: str) -> bool:
    """User turant baat karna ya rokna chahta hai."""
    return is_stop_request(text) or any(word in _URGENT for word in spoken_words(text))
