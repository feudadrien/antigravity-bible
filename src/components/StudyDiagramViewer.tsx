import React, { useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { StudyDiagramHotspot, StudyDiagramKey } from '../data/types';

interface StudyDiagramViewerProps {
  diagramKey: StudyDiagramKey;
  title: string;
  hotspots: StudyDiagramHotspot[];
  onSelectScripture?: (ref: string) => void;
}

const DiagramArtwork: React.FC<{ diagramKey: StudyDiagramKey }> = ({ diagramKey }) => {
  switch (diagramKey) {
    case 'tabernacle-plan':
      return (
        <>
          {/* Outer Linen Courtyard: 100 x 50 cubits */}
          <rect x="80" y="70" width="840" height="400" fill="#F6F1E3" stroke="#8A6A3B" strokeWidth="3" strokeDasharray="10 6" rx="4" />
          <text x="500" y="55" textAnchor="middle" fill="#6E5A3E" fontSize="13" fontWeight="600" letterSpacing="1.6">
            NORTH · COURTYARD (100 CUBITS / 150 FT)
          </text>
          <text x="500" y="496" textAnchor="middle" fill="#6E5A3E" fontSize="12" letterSpacing="1.4">
            SOUTH · WHITE LINEN HANGINGS (5 CUBITS HIGH)
          </text>
          <text x="50" y="270" textAnchor="middle" fill="#6E5A3E" fontSize="12" transform="rotate(-90 50 270)" letterSpacing="1.4">
            WEST (50 CUBITS)
          </text>
          <text x="955" y="270" textAnchor="middle" fill="#22584B" fontSize="12" fontWeight="700" transform="rotate(90 955 270)" letterSpacing="1.4">
            EAST GATE (20 CUBITS)
          </text>

          {/* East Entrance Gate Curtain */}
          <rect x="912" y="190" width="16" height="160" fill="#22584B" stroke="#A8741F" strokeWidth="2" rx="3" />

          {/* Tent of Meeting: 30 x 10 cubits */}
          <rect x="175" y="175" width="335" height="190" fill="#EFE4C8" stroke="#22584B" strokeWidth="3.5" rx="3" />
          {/* Inner Veil separating Holy Place (20c) and Most Holy Place (10c) */}
          <line x1="315" y1="175" x2="315" y2="365" stroke="#9A3B49" strokeWidth="4" strokeDasharray="8 4" />
          <text x="245" y="198" textAnchor="middle" fill="#7D2E3A" fontSize="12" fontWeight="700">
            MOST HOLY PLACE
          </text>
          <text x="245" y="214" textAnchor="middle" fill="#6E5A3E" fontSize="10.5">
            (10 × 10 × 10 cubits)
          </text>
          <text x="412" y="198" textAnchor="middle" fill="#22584B" fontSize="12" fontWeight="700">
            HOLY PLACE (20 × 10 cubits)
          </text>

          {/* Ark of the Covenant */}
          <rect x="220" y="248" width="50" height="44" fill="#DFB05C" stroke="#8C5D12" strokeWidth="2" rx="3" />
          {/* Altar of Incense */}
          <rect x="336" y="256" width="28" height="28" fill="#DFB05C" stroke="#8C5D12" strokeWidth="2" rx="2" />
          {/* Table of Showbread (North) */}
          <rect x="410" y="205" width="52" height="24" fill="#DFB05C" stroke="#8C5D12" strokeWidth="2" rx="2" />
          {/* Golden Lampstand (South) */}
          <circle cx="435" cy="325" r="14" fill="#DFB05C" stroke="#8C5D12" strokeWidth="2" />
          {/* Bronze Laver */}
          <circle cx="615" cy="270" r="24" fill="#B7D0DC" stroke="#8C6239" strokeWidth="3" />
          {/* Altar of Burnt Offering */}
          <rect x="710" y="235" width="70" height="70" fill="#C98A54" stroke="#7A4922" strokeWidth="2.5" rx="3" />
          <rect x="723" y="248" width="44" height="44" fill="none" stroke="#7A4922" strokeWidth="1.5" strokeDasharray="4 3" />
        </>
      );

    case 'solomon-temple':
      return (
        <>
          {/* Outer Court Floor */}
          <rect x="65" y="65" width="870" height="410" fill="#F5F0E3" stroke="#C8BFA8" strokeWidth="2" rx="6" />
          {/* Three-Story Side Chambers wrapping N, W, S */}
          <path
            d="M 145 100 H 635 V 165 H 215 V 375 H 635 V 440 H 145 Z"
            fill="#E5DCC7"
            stroke="#7C6D55"
            strokeWidth="2.5"
          />
          {/* Chamber dividers */}
          {[240, 320, 400, 480, 560].map((x) => (
            <g key={x}>
              <line x1={x} y1="100" x2={x} y2="165" stroke="#9A8C74" strokeWidth="1.5" />
              <line x1={x} y1="375" x2={x} y2="440" stroke="#9A8C74" strokeWidth="1.5" />
            </g>
          ))}
          {/* Main Building Walls (60 x 20 cubits) */}
          <rect x="215" y="165" width="420" height="210" fill="#F8EED6" stroke="#22584B" strokeWidth="4" />
          {/* Oracle / Most Holy Place (20 x 20 cubits) */}
          <rect x="215" y="165" width="145" height="210" fill="#F3E0B2" stroke="#A8741F" strokeWidth="3" />
          <text x="287" y="205" textAnchor="middle" fill="#8C5D12" fontSize="12" fontWeight="700">
            INNER SANCTUARY
          </text>
          <text x="287" y="221" textAnchor="middle" fill="#6E5A3E" fontSize="10.5">
            20 × 20 × 20 cubits
          </text>
          <rect x="255" y="250" width="60" height="40" fill="#DFB05C" stroke="#8C5D12" strokeWidth="2" rx="3" />

          {/* Main Hall (Hekal: 40 x 20 cubits) */}
          <text x="498" y="200" textAnchor="middle" fill="#22584B" fontSize="13" fontWeight="700">
            MAIN HALL / NAVE (40 × 20 CUBITS)
          </text>
          {/* 5 Golden Tables North & 5 Lampstands South */}
          {[395, 440, 485, 530, 575].map((x) => (
            <g key={`f-${x}`}>
              <rect x={x - 10} y="218" width="20" height="12" fill="#DFB05C" stroke="#8C5D12" strokeWidth="1.2" />
              <circle cx={x} cy="322" r="7" fill="#DFB05C" stroke="#8C5D12" strokeWidth="1.2" />
            </g>
          ))}
          <rect x="372" y="257" width="24" height="26" fill="#DFB05C" stroke="#8C5D12" strokeWidth="1.8" />

          {/* Porch / Ulam (10 x 20 cubits) */}
          <rect x="635" y="165" width="80" height="210" fill="#EFE8D7" stroke="#22584B" strokeWidth="3" />
          <text x="675" y="232" textAnchor="middle" fill="#22584B" fontSize="11" fontWeight="700" transform="rotate(-90 675 232)">
            PORCH (10 CUBITS)
          </text>

          {/* Pillars Jachin & Boaz */}
          <circle cx="735" cy="215" r="14" fill="#C98A54" stroke="#7A4922" strokeWidth="2.5" />
          <circle cx="735" cy="325" r="14" fill="#C98A54" stroke="#7A4922" strokeWidth="2.5" />
          <text x="772" y="219" fill="#7A4922" fontSize="11" fontWeight="700">BOAZ</text>
          <text x="772" y="329" fill="#7A4922" fontSize="11" fontWeight="700">JACHIN</text>

          {/* Bronze Sea (SE) */}
          <circle cx="860" cy="365" r="40" fill="#B7D0DC" stroke="#8C6239" strokeWidth="3.5" />
          <text x="860" y="422" textAnchor="middle" fill="#234B5D" fontSize="11" fontWeight="700">
            BRONZE SEA
          </text>
          <text x="500" y="495" textAnchor="middle" fill="#6E5A3E" fontSize="12">
            SOLOMON’S TEMPLE · 1 KINGS 6–7 · CEDAR & DRESSED LIMESTONE OVERLAID WITH GOLD
          </text>
        </>
      );

    case 'herod-temple':
      return (
        <>
          {/* Outer Temple Mount Platform */}
          <rect x="75" y="65" width="850" height="410" fill="#F2ECE0" stroke="#7C6D55" strokeWidth="4" rx="4" />
          {/* Royal Stoa (South) & Solomon's Colonnade (East) */}
          <rect x="75" y="430" width="850" height="45" fill="#DFD5C0" stroke="#7C6D55" strokeWidth="2" />
          <text x="500" y="457" textAnchor="middle" fill="#524938" fontSize="12" fontWeight="700" letterSpacing="1.4">
            ROYAL STOA (SOUTHERN COLONNADE)
          </text>
          <rect x="855" y="65" width="70" height="365" fill="#DFD5C0" stroke="#7C6D55" strokeWidth="2" />
          <text x="890" y="250" textAnchor="middle" fill="#524938" fontSize="11.5" fontWeight="700" transform="rotate(-90 890 250)">
            SOLOMON’S PORCH
          </text>

          {/* Antonia Fortress (NW) */}
          <rect x="95" y="80" width="180" height="78" fill="#D5CBC0" stroke="#635B52" strokeWidth="2.5" rx="3" />
          <text x="185" y="123" textAnchor="middle" fill="#463F39" fontSize="11.5" fontWeight="700">
            ANTONIA FORTRESS
          </text>

          {/* Soreq Dividing Wall */}
          <rect x="195" y="170" width="465" height="205" fill="#ECE4D2" stroke="#9A3B49" strokeWidth="2.5" strokeDasharray="7 4" rx="4" />
          {/* Inner Courts */}
          <rect x="220" y="190" width="420" height="165" fill="#F9F4E8" stroke="#22584B" strokeWidth="3" />
          {/* Court of Women */}
          <rect x="490" y="190" width="150" height="165" fill="#EFE7D4" stroke="#22584B" strokeWidth="2" />
          <text x="565" y="274" textAnchor="middle" fill="#22584B" fontSize="11.5" fontWeight="700">
            COURT OF WOMEN
          </text>
          {/* Court of Priests + Sanctuary */}
          <rect x="255" y="220" width="160" height="105" fill="#F3E0B2" stroke="#A8741F" strokeWidth="3" />
          <line x1="315" y1="220" x2="315" y2="325" stroke="#9A3B49" strokeWidth="3" />
          <text x="345" y="276" textAnchor="middle" fill="#8C5D12" fontSize="12" fontWeight="700">
            SANCTUARY
          </text>
          <rect x="435" y="255" width="32" height="32" fill="#C98A54" stroke="#7A4922" strokeWidth="2" />
          <text x="755" y="405" textAnchor="middle" fill="#6E5A3E" fontSize="12.5" fontWeight="600">
            COURT OF THE GENTILES
          </text>
        </>
      );

    case 'camp-of-israel':
      return (
        <>
          <rect x="40" y="35" width="920" height="470" fill="#F6F2E7" rx="8" />
          {/* Concentric Encampment Rings */}
          <rect x="275" y="150" width="450" height="240" fill="none" stroke="#C5B99E" strokeWidth="1.5" strokeDasharray="6 4" rx="14" />
          {/* Levites Inner Guard */}
          <rect x="370" y="195" width="260" height="150" fill="#E5EFEA" stroke="#22584B" strokeWidth="2" rx="8" />
          <rect x="430" y="232" width="140" height="76" fill="#F3E0B2" stroke="#A8741F" strokeWidth="3" rx="4" />
          <text x="500" y="274" textAnchor="middle" fill="#7D5211" fontSize="12" fontWeight="700">TABERNACLE</text>
          <text x="500" y="216" textAnchor="middle" fill="#22584B" fontSize="10.5" fontWeight="700">MERARI (N)</text>
          <text x="500" y="335" textAnchor="middle" fill="#22584B" fontSize="10.5" fontWeight="700">KOHATH (S)</text>
          <text x="398" y="274" textAnchor="middle" fill="#22584B" fontSize="10" fontWeight="700">GERSHON</text>
          <text x="602" y="274" textAnchor="middle" fill="#22584B" fontSize="10" fontWeight="700">MOSES/AARON</text>

          {/* 4 Tribal Divisions */}
          {/* NORTH */}
          <rect x="335" y="52" width="330" height="72" fill="#E8E4D6" stroke="#6E7C64" strokeWidth="2" rx="8" />
          <text x="500" y="78" textAnchor="middle" fill="#2E3933" fontSize="12" fontWeight="700">NORTH · CAMP OF DAN (157,600)</text>
          <text x="500" y="102" textAnchor="middle" fill="#5B6660" fontSize="11.5">Asher · Dan · Naphtali</text>

          {/* SOUTH */}
          <rect x="335" y="416" width="330" height="72" fill="#E8E4D6" stroke="#8C6E4A" strokeWidth="2" rx="8" />
          <text x="500" y="442" textAnchor="middle" fill="#2E3933" fontSize="12" fontWeight="700">SOUTH · CAMP OF REUBEN (151,450)</text>
          <text x="500" y="466" textAnchor="middle" fill="#5B6660" fontSize="11.5">Simeon · Reuben · Gad</text>

          {/* WEST */}
          <rect x="65" y="195" width="235" height="150" fill="#E6EBF0" stroke="#4D6680" strokeWidth="2" rx="8" />
          <text x="182" y="245" textAnchor="middle" fill="#2E3933" fontSize="12" fontWeight="700">WEST · EPHRAIM</text>
          <text x="182" y="268" textAnchor="middle" fill="#5B6660" fontSize="11.5">Ephraim · Manasseh</text>
          <text x="182" y="288" textAnchor="middle" fill="#5B6660" fontSize="11.5">Benjamin (108,100)</text>

          {/* EAST */}
          <rect x="700" y="195" width="235" height="150" fill="#F3E6CC" stroke="#A8741F" strokeWidth="2.5" rx="8" />
          <text x="817" y="245" textAnchor="middle" fill="#7A5012" fontSize="12" fontWeight="700">EAST · CAMP OF JUDAH</text>
          <text x="817" y="268" textAnchor="middle" fill="#5B6660" fontSize="11.5">Judah · Issachar</text>
          <text x="817" y="288" textAnchor="middle" fill="#5B6660" fontSize="11.5">Zebulun (186,400 · Leads March)</text>
        </>
      );

    case 'jerusalem-solomon':
      return (
        <>
          <rect x="40" y="35" width="920" height="470" fill="#F2EBDC" rx="8" />
          {/* Topographic Valley Contours */}
          <path d="M 650 55 Q 690 245 585 480" fill="none" stroke="#85A7BA" strokeWidth="28" opacity="0.35" strokeLinecap="round" />
          <text x="720" y="220" fill="#4B748C" fontSize="12" fontWeight="700" letterSpacing="1.3">KIDRON VALLEY</text>
          <text x="785" y="150" fill="#5E6B2A" fontSize="12" fontWeight="700">MOUNT OF OLIVES</text>

          <path d="M 190 220 Q 250 430 560 475" fill="none" stroke="#B6997D" strokeWidth="24" opacity="0.35" strokeLinecap="round" />
          <text x="220" y="425" fill="#7D5B3E" fontSize="12" fontWeight="700" letterSpacing="1.3">HINNOM VALLEY</text>

          {/* Ancient City Wall Outline (Temple Mount + City of David + Western Hill) */}
          <path
            d="M 415 88 L 560 88 L 575 215 L 540 370 L 455 425 L 385 360 L 395 220 Z"
            fill="#E7DFCC"
            stroke="#22584B"
            strokeWidth="3.5"
          />
          {/* Temple Mount Precinct */}
          <rect x="425" y="102" width="122" height="96" fill="#F3E0B2" stroke="#A8741F" strokeWidth="2.5" rx="3" />
          <text x="486" y="148" textAnchor="middle" fill="#7D5211" fontSize="11.5" fontWeight="700">TEMPLE MOUNT</text>
          <text x="486" y="164" textAnchor="middle" fill="#6E5A3E" fontSize="10">(Mt. Moriah)</text>

          {/* Royal Palace & City of David */}
          <rect x="440" y="210" width="90" height="44" fill="#DDD2BC" stroke="#7A6B52" strokeWidth="2" />
          <text x="485" y="236" textAnchor="middle" fill="#463E31" fontSize="10.5" fontWeight="700">ROYAL PALACE</text>
          <text x="475" y="315" textAnchor="middle" fill="#22584B" fontSize="12" fontWeight="700">CITY OF DAVID</text>

          {/* Gihon Spring & Tunnel to Siloam */}
          <circle cx="556" cy="312" r="9" fill="#5D99B8" stroke="#FFFFFF" strokeWidth="2" />
          <path d="M 550 315 Q 510 355 468 395" fill="none" stroke="#4D8AA9" strokeWidth="3" strokeDasharray="5 3" />
          <circle cx="465" cy="398" r="10" fill="#5D99B8" stroke="#FFFFFF" strokeWidth="2" />
          <text x="465" y="420" textAnchor="middle" fill="#2C5E78" fontSize="10.5" fontWeight="700">Pool of Siloam</text>
        </>
      );

    case 'armor-of-god':
      return (
        <>
          <rect x="40" y="35" width="920" height="470" fill="#F8F5EE" rx="8" />
          {/* Stylized Architectural Silhouette of Legionary Panoply */}
          {/* Helmet */}
          <path d="M 455 115 C 455 62 545 62 545 115 L 556 130 L 444 130 Z" fill="#CFD7D8" stroke="#3E5054" strokeWidth="2.5" />
          <path d="M 465 128 L 465 152 M 535 128 L 535 152" stroke="#3E5054" strokeWidth="3" />
          {/* Breastplate */}
          <rect x="435" y="160" width="130" height="112" fill="#DCE2E3" stroke="#3E5054" strokeWidth="2.5" rx="14" />
          {[188, 214, 240].map((y) => (
            <line key={y} x1="438" y1={y} x2="562" y2={y} stroke="#6E7F83" strokeWidth="1.5" />
          ))}
          {/* Belt of Truth */}
          <rect x="432" y="274" width="136" height="28" fill="#8C5930" stroke="#4D2E15" strokeWidth="2.5" rx="4" />
          {[465, 488, 512, 535].map((x) => (
            <rect key={x} x={x - 5} y="302" width="10" height="58" fill="#A66D3E" stroke="#4D2E15" strokeWidth="1.5" rx="2" />
          ))}
          {/* Shield of Faith (Right) */}
          <rect x="615" y="170" width="120" height="190" fill="#9E3B33" stroke="#A8741F" strokeWidth="4" rx="12" />
          <circle cx="675" cy="265" r="22" fill="#DFB05C" stroke="#7A4F10" strokeWidth="2.5" />
          {/* Sword of the Spirit (Left) */}
          <path d="M 325 180 L 340 210 L 336 335 L 314 335 L 310 210 Z" fill="#DCE3E6" stroke="#3E5054" strokeWidth="2.5" />
          <rect x="295" y="335" width="60" height="12" fill="#A8741F" stroke="#5A3C0D" strokeWidth="2" rx="3" />
          <rect x="319" y="347" width="12" height="34" fill="#6E4726" stroke="#3E2611" strokeWidth="1.8" />
          {/* Shoes of Peace */}
          <rect x="430" y="415" width="58" height="44" fill="#9E6E46" stroke="#593B21" strokeWidth="2.2" rx="10" />
          <rect x="512" y="415" width="58" height="44" fill="#9E6E46" stroke="#593B21" strokeWidth="2.2" rx="10" />

          {/* Clean Callout Leader Lines */}
          <text x="155" y="100" fill="#22584B" fontSize="12" fontWeight="700">1. HELMET OF SALVATION</text>
          <line x1="330" y1="96" x2="450" y2="96" stroke="#A8741F" strokeWidth="1.4" strokeDasharray="4 3" />
          <text x="155" y="205" fill="#22584B" fontSize="12" fontWeight="700">2. BREASTPLATE</text>
          <text x="155" y="292" fill="#22584B" fontSize="12" fontWeight="700">3. BELT OF TRUTH</text>
          <text x="762" y="268" fill="#22584B" fontSize="12" fontWeight="700">4. SHIELD OF FAITH</text>
          <text x="155" y="362" fill="#22584B" fontSize="12" fontWeight="700">5. SWORD OF THE SPIRIT</text>
          <text x="612" y="442" fill="#22584B" fontSize="12" fontWeight="700">6. SHOES OF PEACE</text>
        </>
      );

    case 'noahs-ark':
      return (
        <>
          <rect x="40" y="35" width="920" height="470" fill="#F7F4EC" rx="8" />
          {/* Hull Cutaway (300 x 50 x 30 cubits) */}
          <rect x="110" y="135" width="780" height="225" fill="#E8D8B9" stroke="#6E4E2E" strokeWidth="4" rx="10" />
          {/* Roof overhang & 1-cubit ventilation window */}
          <path d="M 95 135 L 500 96 L 905 135 Z" fill="#C9A878" stroke="#6E4E2E" strokeWidth="3" />
          <rect x="120" y="136" width="760" height="16" fill="#DCECF4" stroke="#6E4E2E" strokeWidth="1.5" />
          {/* 3 Internal Decks */}
          <line x1="110" y1="220" x2="890" y2="220" stroke="#6E4E2E" strokeWidth="3" />
          <line x1="110" y1="292" x2="890" y2="292" stroke="#6E4E2E" strokeWidth="3" />
          <text x="180" y="190" fill="#5A4024" fontSize="12" fontWeight="700">UPPER (3RD) DECK</text>
          <text x="180" y="262" fill="#5A4024" fontSize="12" fontWeight="700">SECOND DECK</text>
          <text x="180" y="334" fill="#5A4024" fontSize="12" fontWeight="700">LOWER DECK</text>
          {/* Side Door */}
          <rect x="615" y="226" width="48" height="62" fill="#8C5930" stroke="#4D2E15" strokeWidth="2.5" rx="3" />
          {/* Scale Dimension Line */}
          <line x1="110" y1="418" x2="890" y2="418" stroke="#22584B" strokeWidth="2.2" />
          <line x1="110" y1="406" x2="110" y2="430" stroke="#22584B" strokeWidth="2.2" />
          <line x1="890" y1="406" x2="890" y2="430" stroke="#22584B" strokeWidth="2.2" />
          <text x="500" y="446" textAnchor="middle" fill="#22584B" fontSize="13" fontWeight="700">
            LENGTH: 300 CUBITS (~450 FT / 137 M) · WIDTH: 50 CUBITS (~75 FT) · HEIGHT: 30 CUBITS (~45 FT)
          </text>
        </>
      );

    case 'feasts-calendar':
      return (
        <>
          <rect x="40" y="35" width="920" height="470" fill="#F8F5ED" rx="8" />
          {/* Outer Seasonal Wheel */}
          <circle cx="500" cy="270" r="195" fill="#F2EBDC" stroke="#22584B" strokeWidth="3" />
          <circle cx="500" cy="270" r="128" fill="#FAF8F2" stroke="#A8741F" strokeWidth="2" />
          <circle cx="500" cy="270" r="58" fill="#22584B" />
          <text x="500" y="265" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">HEBREW</text>
          <text x="500" y="282" textAnchor="middle" fill="#DFB05C" fontSize="11">CALENDAR</text>

          {/* 12 Month Spokes */}
          {Array.from({ length: 12 }, (_, i) => {
            const angle = ((i * 30 - 90) * Math.PI) / 180;
            const x1 = 500 + 58 * Math.cos(angle);
            const y1 = 270 + 58 * Math.sin(angle);
            const x2 = 500 + 195 * Math.cos(angle);
            const y2 = 270 + 195 * Math.sin(angle);
            const lx = 500 + 162 * Math.cos(angle + Math.PI / 12);
            const ly = 270 + 162 * Math.sin(angle + Math.PI / 12);
            const months = ['Nisan', 'Iyyar', 'Sivan', 'Tammuz', 'Ab', 'Elul', 'Tishri', 'Heshvan', 'Kislev', 'Tebeth', 'Shebat', 'Adar'];
            return (
              <g key={months[i]}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#C9BFA9" strokeWidth="1.2" />
                <text x={lx} y={ly + 4} textAnchor="middle" fill="#2E3933" fontSize="11" fontWeight="700">
                  {months[i]}
                </text>
              </g>
            );
          })}

          <text x="760" y="135" fill="#22584B" fontSize="12.5" fontWeight="700">SPRING FEASTS</text>
          <text x="760" y="154" fill="#5B6660" fontSize="11">Passover · Unleavened Bread</text>
          <text x="760" y="170" fill="#5B6660" fontSize="11">Firstfruits · Pentecost</text>

          <text x="72" y="135" fill="#A8741F" fontSize="12.5" fontWeight="700">AUTUMN FEASTS</text>
          <text x="72" y="154" fill="#5B6660" fontSize="11">Trumpets · Day of Atonement</text>
          <text x="72" y="170" fill="#5B6660" fontSize="11">Feast of Tabernacles</text>
        </>
      );
  }
};

export const StudyDiagramViewer: React.FC<StudyDiagramViewerProps> = ({
  diagramKey,
  title,
  hotspots,
  onSelectScripture,
}) => {
  const [zoom, setZoom] = useState(1);
  const [activeId, setActiveId] = useState<string>(hotspots[0]?.id || '');
  const active = hotspots.find((h) => h.id === activeId) || hotspots[0];

  return (
    <div className="diagram-shell">
      <div className="atlas-toolbar no-print">
        <span className="eyebrow" style={{ color: 'var(--gold)' }}>
          Interactive Architectural Plate · Click Numbered Callouts
        </span>
        <div className="chip-row" style={{ gap: 6 }}>
          <button
            type="button"
            className="icon-btn"
            aria-label="Zoom out diagram"
            onClick={() => setZoom((z) => Math.max(1, Number((z / 1.2).toFixed(2))))}
          >
            <Minus size={14} />
          </button>
          <span className="mono" style={{ fontSize: 11.5, minWidth: 40, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Zoom in diagram"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z * 1.2).toFixed(2))))}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Reset diagram zoom"
            onClick={() => setZoom(1)}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      <div className="diagram-viewport" data-testid="study-diagram-viewer">
        <div style={{ width: `${zoom * 100}%`, minWidth: '100%', transition: 'width 0.16s ease' }}>
          <svg
            viewBox="0 0 1000 540"
            className="diagram-svg"
            role="region"
            aria-label={title}
          >
            <title>{title}</title>
            <DiagramArtwork diagramKey={diagramKey} />

            {/* Interactive Numbered Hotspot Badges */}
            {hotspots.map((h) => {
              const isSelected = active?.id === h.id;
              return (
                <g
                  key={h.id}
                  className="diagram-hotspot"
                  transform={`translate(${h.x}, ${h.y})`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${h.num}. ${h.label}`}
                  onClick={() => setActiveId(h.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveId(h.id);
                    }
                  }}
                >
                  {isSelected && (
                    <circle r="22" fill="rgba(168, 116, 31, 0.28)" />
                  )}
                  <circle
                    r="15"
                    fill={isSelected ? '#A8741F' : '#22584B'}
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                  <text
                    y="4.5"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="13"
                    fontWeight="700"
                    style={{ fontFamily: 'var(--mono)' }}
                  >
                    {h.num}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Numbered Callout Chips */}
      <div className="chip-row" style={{ gap: 6 }}>
        {hotspots.map((h) => (
          <button
            key={h.id}
            type="button"
            className={`chip ${active?.id === h.id ? 'active' : ''}`}
            aria-pressed={active?.id === h.id}
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => setActiveId(h.id)}
          >
            <span className="mono">{h.num}.</span> {h.label}
          </button>
        ))}
      </div>

      {/* Active Hotspot Scholarly Explanation */}
      {active && (
        <div className="atlas-pin-card">
          <strong style={{ fontSize: 15.5 }}>
            {active.num}. {active.label}
          </strong>
          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4 }}>{active.summary}</p>
          {active.refs.length > 0 && (
            <div className="chip-row" style={{ marginTop: 8, gap: 6 }}>
              {active.refs.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="chip"
                  style={{ padding: '3px 9px', fontSize: 11.5 }}
                  onClick={() => onSelectScripture?.(r)}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
