Instrument Serif and Inter, Latin subset, from Google Fonts.
Both are licensed under the SIL Open Font License 1.1: https://openfontlicense.org

Nunito variable (200–1000), self-hosted from https://github.com/google/fonts/tree/main/ofl/nunito. License: Nunito-OFL.txt. Used throughout the US UI and exported cards.

Fraunces (variable, SOFT/WONK/opsz/wght), self-hosted as a Latin subset (`fraunces.woff2`) from https://github.com/google/fonts/tree/main/ofl/fraunces under the SIL Open Font License 1.1. Used for the lowercase "flow day" wordmark in the header and on share cards.

`pinyin.woff2` is Inter (OFL, same as above) cut to the letters pinyin needs, tone marks included (ā á ǎ à … ǖ ǘ ǚ ǜ), because Nunito has no ǐ or ǒ. Used for pinyin on the Chinese name page.

`server/fonts/Yozai-names.ttf` is Yozai Medium (悠哉字体, SIL Open Font License 1.1, https://github.com/lxgw/yozai-font) cut with `pyftsubset` to the characters of `content/names.json` (surnames, given-name characters, 之印名) plus Latin letters, digits, punctuation and pinyin tone marks. It is the handwriting on the Chinese name certificate; cut it again when characters are added to the library, or they will not show there.
