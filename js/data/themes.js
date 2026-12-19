// Datos de temáticas editoriales (textos, titulares, citas, colofones).
const EDITORIAL_THEMES = {
    architecture: {
        name: "Arquitectura & Retícula",
        badge: "Arquitectura",
        accent: "#f59e0b",
        accentName: "Ámbar Offset",
        spreadTitle: "COMPOSICIÓN & ORDEN",
        spreadQuote: "«La retícula actúa como una partitura invisible que confiere dignidad y armonía a cada elemento tipográfico.»",
        headlines: [
            "LA ARQUITECTURA DEL ESPACIO IMPRESO",
            "GEOMETRÍA Y RITMO EN LA RETÍCULA",
            "EL ORDEN VISIBLE DE LA TIPOGRAFÍA",
            "PROPORCIÓN AUREA Y MAQUETACIÓN",
            "ESTUDIO SOBRE EL VACÍO Y LA JERARQUÍA",
            "MANIFIESTO DEL DISEÑO BRUTALISTA"
        ],
        mastheads: [
            { pub: "ARCHIVIO VISUAL", issue: "EDICIÓN N.º 42 — OTOÑO", date: "OCTUBRE 2026", price: "A4 • ISSN 2049-3630" },
            { pub: "TIPOGRAFÍA & FORMA", issue: "MONOGRAFÍA N.º 08", date: "INVIERNO 2026", price: "SUPLEMENTO EDITORIAL" },
            { pub: "RETÍCULA PURA", issue: "VOLUMEN XII — N.º 3", date: "NÚMERO ESPECIAL", price: "COLECCIÓN ARCHIVO" }
        ],
        decks: [
            "Un recorrido por los sistemas de proporciones que transformaron la prensa moderna en una disciplina de precisión óptica.",
            "Análisis morfológico de las estructuras ortogonales aplicadas al diseño de publicaciones editoriales de alta gama.",
            "La retícula como partitura visual: cómo equilibrar la tensión entre el espacio lleno y el silencio tipográfico."
        ],
        quotes: [
            { text: "«El sistema de retículas es una actitud que busca alcanzar la claridad dentro de la complejidad.»", author: "JOSEF MÜLLER-BROCKMANN" },
            { text: "«La tipografía es el arte de hacer digno el contenido mediante proporciones matemáticas.»", author: "JAN TSCHICHOLD" },
            { text: "«El diseño editorial no es decoración, es la estructura invisible que guía la mirada.»", author: "EMIL RUDER" }
        ],
        colophons: [
            { title: "COLOFÓN & FICHA", text: "Compuesto en matriz modular ortogonal sobre pliego A4 (1:1.4142). Control estricto de huérfanas, viudas y ríos tipográficos." },
            { title: "NOTAS DE REDACCIÓN", text: "Impreso bajo normas internacionales de maquetación y tipometría. Cero desbordes y alineación estricta de líneas base." }
        ],
        bodySentences: [
            "La estructuración modular de la página constituye el núcleo fundamental del diseño editorial contemporáneo.",
            "Cada columna responde a un cálculo milimétrico que regula tanto el flujo de lectura como la respiración visual.",
            "El uso riguroso de retículas previene la fatiga ocular y otorga a las publicaciones un rigor formal inquebrantable.",
            "Los márgenes y canales actúan como silencios musicales que separan los distintos movimientos de la información.",
            "Cuando el texto y la imagen convergen en coordenadas proporcionales, la página adquiere una monumentalidad atemporal.",
            "La eliminación de líneas huérfanas y el control estricto del espaciado garantizan una experiencia fluida."
        ]
    },
    fashion: {
        name: "Moda & Alta Costura",
        badge: "Alta Costura",
        accent: "#e11d48",
        accentName: "Rojo Suizo",
        spreadTitle: "VOLUMEN & SILUETA",
        spreadQuote: "«El traje no es un adorno superfluo, es la escultura viva del cuerpo humano en movimiento constante.»",
        headlines: [
            "SILUETA, VOLUMEN Y DESCONSTRUCCIÓN",
            "EL NUEVO MINIMALISMO DE ATELIER",
            "ANATOMÍA DEL MOVIMIENTO RADICAL",
            "MONOCROMÍA Y CAÍDA DEL TEJIDO",
            "CRÓNICA DE LA ALTA COSTURA PARISINA",
            "VANGUARDIA EN LA PASARELA MODERNA"
        ],
        mastheads: [
            { pub: "REVUE D'ATELIER", issue: "N.º 84 — AUTOMNE/HIVER", date: "NOVEMBRE 2026", price: "ÉDITION LIMITÉE" },
            { pub: "MODA & MATERIA", issue: "CAHIER SPÉCIAL N.º 12", date: "OCTOBRE 2026", price: "HAUTE IMPRESSION" },
            { pub: "COUTURE MONOCHROME", issue: "NUMÉRO PREMIER", date: "SAISON 2026", price: "ARCHIVES DE STYLE" }
        ],
        decks: [
            "Exploración formal sobre la tensión entre el patronaje tridimensional y la pureza geométrica del tejido crudo.",
            "Un manifiesto visual sobre el renacimiento de las líneas puras frente al exceso efímero de las tendencias masivas.",
            "Diálogo estético entre la arquitectura brutalista y la confección artesanal de los grandes talleres contemporáneos."
        ],
        quotes: [
            { text: "«La elegancia es eliminación, sobriedad y la renuncia voluntaria al artificio innecesario.»", author: "CRISTÓBAL BALENCIAGA" },
            { text: "«Creo que la ropa negra es lo más perezoso y fácil, pero al mismo tiempo lo más misterioso y absoluto.»", author: "YOHJI YAMAMOTO" },
            { text: "«Para crear algo verdaderamente nuevo hay que destruir primero los cánones preconcebidos de la belleza.»", author: "REI KAWAKUBO" }
        ],
        colophons: [
            { title: "FICHA TÉCNICA TEXTIL", text: "Lana virgen peinada, seda cruda y lino de hilatura artesanal. Fotografía en negativo analógico de grano medio." },
            { title: "CRÉDITOS EDITORIALES", text: "Dirección de arte en París. Tipografía en contraste extremo con acentos itálicos de alta costura." }
        ],
        bodySentences: [
            "El corte al bies redefine la relación orgánica entre el drapeado natural y la estructura anatómica del cuerpo.",
            "Cada prenda manifiesta una resistencia silenciosa ante la aceleración vertiginosa del consumo moderno.",
            "La textura del tejido dialoga con el vacío de la página en una composición de silencio visual absoluto.",
            "El contraste de pesos tipográficos refleja la dualidad entre la rigidez del sastre y la fluidez de la seda.",
            "En la sobriedad del blanco y negro, la luz revela los matices microscópicos de cada hilada artesanal.",
            "La costura contemporánea se sitúa en la frontera exacta entre la escultura textil y la arquitectura portátil."
        ]
    },
    music: {
        name: "Música & Cultura Underground",
        badge: "Underground",
        accent: "#ea580c",
        accentName: "Naranja Brutalista",
        spreadTitle: "POLIRRITMIA & FRECUENCIA",
        spreadQuote: "«El ruido no es la ausencia de música, es la presencia visceral de la vida urbana amplificada.»",
        headlines: [
            "RITMO SÍNCOPA Y SÍNTESIS MODULAR",
            "FRECUENCIAS DEL TECHNO SUBTERRÁNEO",
            "PAISAJES SONOROS DE HORMIGÓN",
            "ACÚSTICA INDUSTRIAL Y BRUTALISMO",
            "DISRUPCIÓN ARMÓNICA Y PULSO ANALÓGICO",
            "MANIFIESTO DEL SONIDO RESISTENTE"
        ],
        mastheads: [
            { pub: "SUB-FREQUENCY", issue: "TAPE N.º 33 — UNDERGROUND", date: "BERLÍN 2026", price: "DIY FANZINE • 140 BPM" },
            { pub: "MODULAR RESISTANCE", issue: "ANALOGUE EDITION 04", date: "OTOÑO 2026", price: "SONIC ARCHIVE" },
            { pub: "KRAFT-SONIC", issue: "VOL. 09 — BASSLINE", date: "OCTUBRE 2026", price: "PRINT & TAPE" }
        ],
        decks: [
            "Investigación sobre la subcultura de sintetizadores modulares y los clubes industriales de cemento armado en Europa central.",
            "Cómo las frecuencias subgraves y la repetición hipnótica transformaron la arquitectura nocturna en santuarios sónicos.",
            "Del magnetófono de bobina abierta a los algoritmos generativos: la arqueología del sonido crudo contemporáneo."
        ],
        quotes: [
            { text: "«La música ambiental no exige ser escuchada con atención; debe ser tan ignorable como interesante.»", author: "BRIAN ENO" },
            { text: "«No tengo nada que decir y lo estoy diciendo, y eso es poesía tal como la necesito.»", author: "JOHN CAGE" },
            { text: "«El compositor contemporáneo construye una catedral acústica donde cada segundo es un bloque de tensión.»", author: "PIERRE BOULEZ" }
        ],
        colophons: [
            { title: "REGISTRO ACÚSTICO", text: "Grabado en cinta magnética de 1/4 pulgada a 38 cm/s. Masterizado con limitadores valvulares vintage." },
            { title: "FICHA SONORA", text: "Monografía impresa en papel kraft reciclado de 120 g/m² con tipografía monoespaciada de código." }
        ],
        bodySentences: [
            "Las frecuencias graves modulan el espacio físico creando una resonancia palpable en las vigas del recinto.",
            "El circuito analógico introduce imperfecciones microtonales que humanizan el rigor implacable de la caja de ritmos.",
            "La cultura de fanzine rescata la inmediatez gráfica del fotolito quemado y la tinta negra de rodillo veloz.",
            "En la repetición del bucle sónico subyace una meditación urbana sobre la máquina y la velocidad industrial.",
            "Los sintetizadores de voltaje controlado dibujan paisajes armónicos de una aspereza reconfortante.",
            "La retícula tipográfica se convierte en una partitura gráfica donde cada módulo marca un compás sincopado."
        ]
    },
    technology: {
        name: "Tecnología & Nuevos Medios",
        badge: "Cibernética",
        accent: "#2563eb",
        accentName: "Azul Klein",
        spreadTitle: "ALGORITMO & COGNICIÓN",
        spreadQuote: "«Estamos programando no solo herramientas para calcular, sino espejos en los que la mente humana se reexamina.»",
        headlines: [
            "ALGORITMOS, CIBERNÉTICA Y LATENCIA CERO",
            "FRONTERAS DE LA INTELIGENCIA ARTIFICIAL",
            "PROMPTS, TENSORES Y NUEVAS VISUALIDADES",
            "ARQUITECTURA DE DATOS DISTRIBUIDOS",
            "LA INTERFAZ CUÁNTICA DEL MAÑANA",
            "ECOLOGÍA DE REDES Y CÓDIGO ABIERTO"
        ],
        mastheads: [
            { pub: "NEURAL REVIEW", issue: "PAPER 102 — TENSOR CORE", date: "NOV. 2026", price: "PEER REVIEWED • OPEN" },
            { pub: "CYBERNETICA", issue: "VOL. 58 — QUANTUM AI", date: "OCTUBRE 2026", price: "LABORATORY LOG" },
            { pub: "ALGO-GRAPHY", issue: "ISSUE 07 — SYNTHESIS", date: "EDICIÓN 2026", price: "DIGITAL & PRINT" }
        ],
        decks: [
            "Análisis sobre la convergencia de modelos masivos de lenguaje, agentes autónomos y diseño de sistemas complejos.",
            "La transición de las interfaces gráficas tradicionales hacia entornos computacionales fluidos e inteligentes.",
            "Un ensayo riguroso sobre la preservación de la privacidad, la soberanía de datos y la ética del código abierto."
        ],
        quotes: [
            { text: "«Solo podemos ver poco hacia adelante, pero lo suficiente para darnos cuenta de que hay mucho por hacer.»", author: "ALAN TURING" },
            { text: "«La información es información, ni materia ni energía. Quien no reconozca esto no entenderá el mundo.»", author: "NORBERT WIENER" },
            { text: "«La tecnología debe amplificar el intelecto humano y potenciar nuestra capacidad cooperativa colectiva.»", author: "DOUGLAS ENGELBART" }
        ],
        colophons: [
            { title: "NOTAS DE PROTOCOLO", text: "Compilado bajo estándares abiertos de la web moderna. Microchips de arquitectura neuromórfica." },
            { title: "FICHA TÉCNICA IA", text: "Modelos neuronales transformer multimodales ejecutados en clústeres de cómputo cuántico distribuido." }
        ],
        bodySentences: [
            "Los sistemas conexionistas aprenden representaciones latentes a través de miles de millones de parámetros entrenados.",
            "La latencia milimétrica en la inferencia abre el camino hacia asistentes que dialogan en tiempo real sin pausas.",
            "El código fuente abierto se erige como el patrimonio intelectual colectivo más robusto de nuestra civilización.",
            "La visualización de hiperplanos dimensionales exige una síntesis gráfica de máxima claridad tipográfica.",
            "La descentralización de los modelos garantiza que la innovación permanezca distribuida y accesible para todos.",
            "El diseño modular de la información es el lenguaje universal que une la ingeniería de datos con la cognición humana."
        ]
    },
    art: {
        name: "Arte Contemporáneo & Manifiesto",
        badge: "Manifiesto",
        accent: "#059669",
        accentName: "Verde Editorial",
        spreadTitle: "VACÍO & RADICALIDAD",
        spreadQuote: "«El arte no reproduce lo visible; hace visible lo que de otro modo permanecería en la sombra del olvido.»",
        headlines: [
            "DESMATERIALIZACIÓN DEL OBJETO PLÁSTICO",
            "EL VACÍO COMO DISCURSO MONUMENTAL",
            "CRÍTICA INSTITUCIONAL Y FORMA PURA",
            "ARTEFACTOS Y DISRUPCIÓN ESTÉTICA",
            "LA RADICALIDAD DEL LIENZO MONOCROMO",
            "MANIFIESTO POR LA PRAXIS CONCEPTUAL"
        ],
        mastheads: [
            { pub: "MANIFESTO KUNST", issue: "FOLIO N.º 19 — DÉTOURNEMENT", date: "BASEL 2026", price: "PUBLICACIÓN CRÍTICA" },
            { pub: "DIALÉCTICA VISUAL", issue: "CUADERNO N.º 05", date: "ZÚRICH 2026", price: "TEXTOS & TEORÍA" },
            { pub: "EPHEMERA ART", issue: "MONOGRAFÍA LIMITADA", date: "OTOÑO 2026", price: "FONDO DE ARCHIVO" }
        ],
        decks: [
            "Cuestionamiento del espacio galerístico como cubo blanco neutral y propuestas para una intervención pública radical.",
            "Un recorrido histórico por los manifiestos que dinamitaron la figuración en pos de la idea pura y la desmaterialización.",
            "El silencio del blanco sobre blanco: cómo el vacío se transforma en la presencia espacial más imponente."
        ],
        quotes: [
            { text: "«El arte es un juego entre todos los hombres de todas las épocas, despojado de fines utilitarios.»", author: "MARCEL DUCHAMP" },
            { text: "«El suprematismo es el nuevo realismo pictórico; la liberación de la nada hacia el espacio puro.»", author: "KAZIMIR MALÉVICH" },
            { text: "«Una obra de arte no necesita tener muchas partes; una o dos formas simples bastan para articular el espacio.»", author: "DONALD JUDD" }
        ],
        colophons: [
            { title: "CATÁLOGO RAZONADO", text: "Instalación efímera en sala principal. Yeso crudo, acero corten, luz cenital y pigmentos minerales." },
            { title: "FICHA CURATORIAL", text: "Exposición itinerante sobre el espacio negativo y la fenomenología de la percepción contemporánea." }
        ],
        bodySentences: [
            "La experiencia estética se produce en el instante preciso en que el espectador renuncia a buscar una narrativa lineal.",
            "El lienzo no funciona como una ventana al mundo exterior, sino como una presencia física autónoma e irreductible.",
            "El uso estricto del espacio negativo en la página evoca la quietud reverencial de una sala de museo despojada.",
            "La tipografía geométrica actúa como un soporte conceptual que no adorna, sino que enuncia la tesis con contundencia.",
            "En la austeridad de los materiales elegidos se revela una postura política frente a la saturación comercial del arte.",
            "La obra de arte abierta se completa únicamente a través de la mirada reflexiva de quien se detiene a habitarla."
        ]
    }
};

const EDITORIAL_BANKS = EDITORIAL_THEMES.architecture;
