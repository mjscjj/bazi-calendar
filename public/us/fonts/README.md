Instrument Serif and Inter, Latin subset, from Google Fonts.
Both are licensed under the SIL Open Font License 1.1: https://openfontlicense.org

Nunito variable (200–1000), self-hosted from https://github.com/google/fonts/tree/main/ofl/nunito. License: Nunito-OFL.txt. Used throughout the US UI and exported cards. The pages load `nunito-v1.woff2`, the same font cut with `pyftsubset` to Latin, punctuation and symbols (277 KB → 66 KB; Cyrillic letters fall back to the system font); a new cut takes a new number, fonts are cached for a year. `nunito.ttf` stays for the server (name certificates).

`pinyin.woff2` is Inter (OFL, same as above) cut to the letters pinyin needs, tone marks included (ā á ǎ à … ǖ ǘ ǚ ǜ), because Nunito has no ǐ or ǒ. Used for pinyin on the Chinese name page.

`server/fonts/Yozai-names.ttf` is Yozai Medium (悠哉字体, SIL Open Font License 1.1, https://github.com/lxgw/yozai-font) cut with `pyftsubset` to the characters of `content/names.json` (surnames, given-name characters, 之印名) plus Latin letters, digits, punctuation and pinyin tone marks. It is the handwriting on the Chinese name certificate; cut it again when characters are added to the library, or they will not show there.
