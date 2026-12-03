/**
 * UI strings. English is the source; Hindi follows everyday usage (the words
 * people actually say in India - e.g. "Dashboard" stays recognisable where a
 * literal translation would confuse). Add a language by adding a column.
 * Missing keys fall back to English, so a new feature never shows blanks.
 */
export const LANGUAGES = [
  { code: "en", label: "English", short: "EN" },
  { code: "hi", label: "हिन्दी", short: "हिं" },
];

export const STRINGS = {
  en: {
    "nav.dashboard": "Dashboard", "nav.calculator": "Calculator", "nav.timebank": "Time Bank",
    "nav.insights": "AI Insights", "nav.circles": "Circles", "nav.leaderboard": "Leaderboard",
    "nav.profile": "Profile", "nav.support": "Support", "nav.feedback": "Feedback", "nav.admin": "Admin", "nav.site": "Main site",
    "nav.signout": "Sign out", "nav.more": "More", "nav.home": "Home", "nav.log": "Log", "nav.scan": "Scan QR",
    "nav.credits": "credits", "nav.install": "Install app", "nav.language": "Language",
    "common.refresh": "Refresh", "common.refreshed": "Refreshed — everything is up to date",
    "common.cancel": "Cancel", "common.save": "Save", "common.back": "Back", "common.confirm": "Confirm",
    "common.loading": "Loading…",

    "dash.eyebrow": "Your impact", "dash.stats": "Sustainability stats", "dash.story": "Your carbon story", "dash.compare": "You vs your circle", "dash.challenges": "Weekly challenges",
    "dash.logActivity": "Log activity", "dash.offerService": "Offer a service",

    "calc.eyebrow": "Carbon tracking", "calc.title": "Carbon Calculator",
    "calc.sub": "Live estimate as you type. India-first factors: CEA grid, DEFRA transport, IPCC fuels.",
    "calc.transport": "Transport", "calc.electricity": "Electricity", "calc.cooking": "Cooking gas",
    "calc.food": "Food", "calc.consumption": "Shopping",
    "calc.log": "Log activity", "calc.logging": "Logging…", "calc.live": "Live estimate", "calc.diet": "Your diet", "calc.dietAll": "All", "calc.dietVegan": "Vegan", "calc.dietVeg": "Veg", "calc.dietEgg": "Egg", "calc.dietNonVeg": "Non-veg", "calc.dietJain": "Jain", "calc.whatAte": "What did you eat?", "calc.servings": "Servings / plates", "calc.cuisine": "Cuisine", "ch.emissions": "Emissions", "ch.saved": "CO₂ saved", "ch.credits": "Time credits", "ch.d30": "30 days", "ch.w12": "12 weeks", "ch.m12": "12 months", "ch.total": "Total", "ch.avg": "Average", "ch.day": "day", "ch.week": "week", "ch.month": "month", "ch.change": "Latest vs previous", "ch.byCat": "By category", "ch.empty": "Nothing here yet for this range — log an activity and watch it appear.", "ch.average": "average", "cmp.lessBetter": "less is better", "cmp.moreBetter": "more is better", "cmp.months": "last 6 months", "cmp.you": "You", "cmp.avg": "Circle average", "cmp.noLogs": "no logs yet", "cmp.invite": "Invite friends to your circle to see how you compare.", "cmp.manage": "Manage circles", "est.title": "Don't know your units?", "est.sub": "Estimate from your appliances", "est.use": "Use", "est.perDay": "a day", "est.note": "Typical BEE star-rated wattages. Counts as self-reported; scan a bill to verify.", "calc.today": "Logged today", "calc.yourRegion": "your region", "calc.searchFood": "Search: dosa, poha…", "calc.dishes": "dishes", "calc.noFood": "Nothing matches — try another spelling or diet.", "calc.swap": "Lower-carbon swap", "calc.less": "less", "help.tab": "Ask for help", "dash.morning": "Good morning", "dash.afternoon": "Good afternoon", "dash.evening": "Good evening", "dash.night": "Hello", "dash.streak": "{n}-day logging streak", "dash.streakStart": "Log today to start a streak", "dash.today": "{n} logged today", "dash.todayKg": "Today: {kg} kg logged · an average Indian ≈ 5.5 kg a day", "dash.todayNone": "Nothing logged yet today", "dash.goalTitle": "Low-carbon trips this week", "dash.goalHint": "{n} more bus, metro, walk, cycle or shared trip to hit this week's goal.", "dash.goalDone": "Goal reached — every extra trip is a bonus.", "dash.logTrip": "Log a trip", "dash.equals": "Your {kg} kg saved is about", "dash.eqKm": "{n} km not driven in a petrol car", "dash.eqLpg": "{n} LPG cylinders' worth of CO₂", "dash.eqDays": "{n} days of an average Indian's footprint", "cel.ok": "Nice!", "cel.tier": "You reached {tier}", "cel.tierHint": "Your points moved you up a level. Keep logging and helping friends to reach the next one.", "cel.firstEx": "Your first Time Bank exchange is complete", "cel.firstExHint": "An hour of help, verified by two QR scans. That's what the whole app is built on.", "cel.streak": "{n}-day streak!", "cel.streakHint": "You've logged something every day for {n} days. Habits are what move the number.", "dash.todo": "What do you want to do today?", "dash.qLog": "Log an activity", "dash.qOffer": "Offer your time", "dash.qTips": "My AI tips", "help.ask": "Ask your circle for help", "help.askHint": "Say what you need and by when. The first friend who taps \"I can help\" gets it; then it runs like any exchange, with QR check-in and credits paid for measured time.", "help.what": "What do you need?", "help.deadline": "Needed by", "help.extended": "Also show to friends of my circle (they must use the QR check-in)", "help.post": "Post request", "help.friendsNeed": "Friends who need help", "help.none": "No open requests right now", "help.noneHint": "When someone in your circle asks for help, it shows up here.", "help.canHelp": "I can help", "help.mine": "Your requests", "help.overdue": "The deadline has passed - is the work done?", "help.extend": "Give more time", "help.notDone": "Not done - cancel", "help.done": "It's done", "help.join": "Join online session", "quick.title": "Your usuals", "quick.hint": "one tap logs it again — same checks, undo anytime", "quick.logged": "Logged", "quick.undo": "Undo", "quick.undone": "Undone",
    "calc.startTrip": "Start trip", "calc.stopTrip": "Stop trip", "calc.verifyTrip": "Verify & log trip",
    "calc.scanBill": "Scan electricity bill (auto-fill)", "calc.scanTicket": "Scan ticket (adds proof)",
    "calc.useValues": "Use these values", "calc.retake": "Retake",
    "calc.recommended": "Recommended for you", "calc.history": "Recent activity",
    "calc.howMeasured": "How this is measured & verified",
    "calc.lpg": "LPG cylinder", "calc.png": "Piped gas (PNG)", "calc.howCook": "How do you cook?",
    "calc.cylinders": "Cylinders used up", "calc.cylSize": "Cylinder size",

    "bank.eyebrow": "Time Banking", "bank.title": "Service Exchange",
    "bank.sub": "One hour equals 10 credits, whatever the skill. Sessions are verified by a QR scan between your phones.",
    "bank.browse": "Browse", "bank.post": "Post a service", "bank.mine": "My exchanges", "bank.statement": "Credit statement",
    "bank.offer": "+ Offer a service", "bank.request": "Request this", "bank.accept": "Accept",
    "bank.start": "Start session", "bank.end": "End session", "bank.scanStart": "Scan start QR", "bank.scanEnd": "Scan end QR",
    "bank.confirmRate": "Confirm & rate", "bank.dispute": "Dispute", "bank.cancelEx": "Cancel exchange",
    "bank.matched": "Matched for you", "bank.all": "All services", "bank.how": "How a verified exchange works",
    "bank.summary": "Your time bank", "bank.spendable": "Spendable", "bank.reserved": "Reserved", "bank.open": "Open exchanges",
    "bank.circle": "Your circle", "bank.members": "members", "bank.invite": "Invite code",

    "ins.eyebrow": "Personalised", "ins.title": "AI Insights", "ins.try": "I'll try this", "ins.notForMe": "Not for me",

    "circ.eyebrow": "Friend groups", "circ.title": "Your Circles", "circ.create": "Create a circle", "circ.join": "Join with a code",
    "lb.title": "Leaderboard", "prof.title": "Your profile", "prof.save": "Save changes",
  },
  hi: {
    "nav.dashboard": "डैशबोर्ड", "nav.calculator": "कैलकुलेटर", "nav.timebank": "टाइम बैंक",
    "nav.insights": "AI सुझाव", "nav.circles": "मंडलियाँ", "nav.leaderboard": "लीडरबोर्ड",
    "nav.profile": "प्रोफ़ाइल", "nav.support": "सहायता", "nav.feedback": "सुझाव", "nav.admin": "एडमिन", "nav.site": "मुख्य साइट",
    "nav.signout": "साइन आउट", "nav.more": "और", "nav.home": "होम", "nav.log": "दर्ज करें", "nav.scan": "QR स्कैन",
    "nav.credits": "क्रेडिट", "nav.install": "ऐप इंस्टॉल करें", "nav.language": "भाषा",
    "common.refresh": "रीफ़्रेश", "common.refreshed": "रीफ़्रेश हो गया — सब कुछ अपडेट है",
    "common.cancel": "रद्द करें", "common.save": "सहेजें", "common.back": "वापस", "common.confirm": "पुष्टि करें",
    "common.loading": "लोड हो रहा है…",

    "dash.eyebrow": "आपका प्रभाव", "dash.stats": "स्थिरता आँकड़े", "dash.story": "आपकी कार्बन कहानी", "dash.compare": "आप बनाम आपका सर्कल", "dash.challenges": "साप्ताहिक चुनौतियाँ",
    "dash.logActivity": "गतिविधि दर्ज करें", "dash.offerService": "सेवा दें",

    "calc.eyebrow": "कार्बन ट्रैकिंग", "calc.title": "कार्बन कैलकुलेटर",
    "calc.sub": "लिखते ही अनुमान। भारत के मानक: CEA ग्रिड, DEFRA परिवहन, IPCC ईंधन।",
    "calc.transport": "परिवहन", "calc.electricity": "बिजली", "calc.cooking": "रसोई गैस",
    "calc.food": "भोजन", "calc.consumption": "ख़रीदारी",
    "calc.log": "गतिविधि दर्ज करें", "calc.logging": "दर्ज हो रहा है…", "calc.live": "तुरंत अनुमान", "calc.diet": "आपका भोजन", "calc.dietAll": "सभी", "calc.dietVegan": "वीगन", "calc.dietVeg": "शाकाहारी", "calc.dietEgg": "अंडा", "calc.dietNonVeg": "मांसाहारी", "calc.dietJain": "जैन", "calc.whatAte": "आपने क्या खाया?", "calc.servings": "थाली / सर्विंग", "calc.cuisine": "व्यंजन क्षेत्र", "ch.emissions": "उत्सर्जन", "ch.saved": "बचा CO₂", "ch.credits": "टाइम क्रेडिट", "ch.d30": "30 दिन", "ch.w12": "12 सप्ताह", "ch.m12": "12 महीने", "ch.total": "कुल", "ch.avg": "औसत", "ch.day": "दिन", "ch.week": "सप्ताह", "ch.month": "महीना", "ch.change": "पिछले से तुलना", "ch.byCat": "श्रेणी अनुसार", "ch.empty": "इस अवधि में अभी कुछ नहीं — कोई गतिविधि दर्ज करें।", "ch.average": "औसत", "cmp.lessBetter": "कम बेहतर है", "cmp.moreBetter": "ज़्यादा बेहतर है", "cmp.months": "पिछले 6 महीने", "cmp.you": "आप", "cmp.avg": "सर्कल औसत", "cmp.noLogs": "अभी कोई प्रविष्टि नहीं", "cmp.invite": "तुलना देखने के लिए दोस्तों को सर्कल में बुलाएँ।", "cmp.manage": "सर्कल प्रबंधित करें", "est.title": "यूनिट नहीं पता?", "est.sub": "अपने उपकरणों से अनुमान लगाएँ", "est.use": "उपयोग करें", "est.perDay": "प्रतिदिन", "est.note": "सामान्य BEE स्टार वॉटेज। स्व-रिपोर्टेड माना जाएगा; सत्यापन हेतु बिल स्कैन करें।", "calc.today": "आज दर्ज", "calc.yourRegion": "आपका क्षेत्र", "calc.searchFood": "खोजें: डोसा, पोहा…", "calc.dishes": "व्यंजन", "calc.noFood": "कुछ नहीं मिला — दूसरी वर्तनी या आहार चुनें।", "calc.swap": "कम कार्बन विकल्प", "calc.less": "कम", "help.tab": "मदद माँगें", "dash.morning": "सुप्रभात", "dash.afternoon": "नमस्कार", "dash.evening": "शुभ संध्या", "dash.night": "नमस्ते", "dash.streak": "लगातार {n} दिन दर्ज", "dash.streakStart": "आज दर्ज करें और सिलसिला शुरू करें", "dash.today": "आज {n} प्रविष्टियाँ", "dash.todayKg": "आज: {kg} kg दर्ज · औसत भारतीय ≈ 5.5 kg प्रतिदिन", "dash.todayNone": "आज अभी कुछ दर्ज नहीं", "dash.goalTitle": "इस सप्ताह कम-कार्बन यात्राएँ", "dash.goalHint": "इस सप्ताह का लक्ष्य पूरा करने के लिए {n} और बस, मेट्रो, पैदल, साइकिल या साझा यात्रा।", "dash.goalDone": "लक्ष्य पूरा — हर अतिरिक्त यात्रा बोनस है।", "dash.logTrip": "यात्रा दर्ज करें", "dash.equals": "आपके बचाए {kg} kg लगभग", "dash.eqKm": "पेट्रोल कार में {n} km न चलाने के बराबर", "dash.eqLpg": "{n} LPG सिलेंडर के CO₂ के बराबर", "dash.eqDays": "औसत भारतीय के {n} दिनों के फ़ुटप्रिंट के बराबर", "cel.ok": "बढ़िया!", "cel.tier": "आप {tier} बन गए", "cel.tierHint": "आपके अंकों ने आपको अगले स्तर पर पहुँचा दिया। दर्ज करते रहें और दोस्तों की मदद करते रहें।", "cel.firstEx": "आपका पहला टाइम बैंक एक्सचेंज पूरा हुआ", "cel.firstExHint": "एक घंटे की मदद, दो QR स्कैन से सत्यापित। पूरा ऐप इसी पर बना है।", "cel.streak": "लगातार {n} दिन!", "cel.streakHint": "आपने {n} दिनों तक रोज़ कुछ दर्ज किया। आदतें ही संख्या बदलती हैं।", "dash.todo": "आज आप क्या करना चाहेंगे?", "dash.qLog": "गतिविधि दर्ज करें", "dash.qOffer": "अपना समय दें", "dash.qTips": "मेरे AI सुझाव", "help.ask": "अपने सर्कल से मदद माँगें", "help.askHint": "बताएँ क्या चाहिए और कब तक। जो दोस्त पहले \"मैं मदद करूँगा\" दबाएगा, काम उसे मिलेगा; फिर यह QR चेक-इन के साथ सामान्य एक्सचेंज की तरह चलेगा।", "help.what": "आपको क्या चाहिए?", "help.deadline": "कब तक चाहिए", "help.extended": "मेरे सर्कल के दोस्तों के दोस्तों को भी दिखाएँ (उन्हें QR चेक-इन करना होगा)", "help.post": "अनुरोध पोस्ट करें", "help.friendsNeed": "जिन दोस्तों को मदद चाहिए", "help.none": "अभी कोई खुला अनुरोध नहीं", "help.noneHint": "जब सर्कल में कोई मदद माँगेगा, यहाँ दिखेगा।", "help.canHelp": "मैं मदद करूँगा", "help.mine": "आपके अनुरोध", "help.overdue": "समय-सीमा निकल गई — क्या काम पूरा हुआ?", "help.extend": "और समय दें", "help.notDone": "पूरा नहीं — रद्द करें", "help.done": "पूरा हो गया", "help.join": "ऑनलाइन सत्र में जुड़ें", "quick.title": "आपकी रोज़ की प्रविष्टियाँ", "quick.hint": "एक टैप में फिर से दर्ज करें — वही जाँच, कभी भी वापस लें", "quick.logged": "दर्ज किया", "quick.undo": "वापस लें", "quick.undone": "वापस लिया गया",
    "calc.startTrip": "यात्रा शुरू करें", "calc.stopTrip": "यात्रा रोकें", "calc.verifyTrip": "जाँचें और दर्ज करें",
    "calc.scanBill": "बिजली का बिल स्कैन करें (अपने-आप भरेगा)", "calc.scanTicket": "टिकट स्कैन करें (प्रमाण जोड़ें)",
    "calc.useValues": "ये मान इस्तेमाल करें", "calc.retake": "फिर से फ़ोटो लें",
    "calc.recommended": "आपके लिए सुझाव", "calc.history": "हाल की गतिविधि",
    "calc.howMeasured": "यह कैसे मापा और जाँचा जाता है",
    "calc.lpg": "LPG सिलेंडर", "calc.png": "पाइप गैस (PNG)", "calc.howCook": "आप किससे खाना बनाते हैं?",
    "calc.cylinders": "ख़त्म हुए सिलेंडर", "calc.cylSize": "सिलेंडर का आकार",

    "bank.eyebrow": "टाइम बैंकिंग", "bank.title": "सेवा विनिमय",
    "bank.sub": "एक घंटा = 10 क्रेडिट, हुनर कोई भी हो। सत्र दोनों फ़ोनों के बीच QR स्कैन से सत्यापित होते हैं।",
    "bank.browse": "देखें", "bank.post": "सेवा पोस्ट करें", "bank.mine": "मेरे विनिमय", "bank.statement": "क्रेडिट विवरण",
    "bank.offer": "+ सेवा दें", "bank.request": "अनुरोध करें", "bank.accept": "स्वीकार करें",
    "bank.start": "सत्र शुरू करें", "bank.end": "सत्र समाप्त करें", "bank.scanStart": "शुरुआती QR स्कैन करें", "bank.scanEnd": "समापन QR स्कैन करें",
    "bank.confirmRate": "पुष्टि और रेटिंग", "bank.dispute": "विवाद दर्ज करें", "bank.cancelEx": "विनिमय रद्द करें",
    "bank.matched": "आपके लिए मिलान", "bank.all": "सभी सेवाएँ", "bank.how": "सत्यापित विनिमय कैसे होता है",
    "bank.summary": "आपका टाइम बैंक", "bank.spendable": "ख़र्च योग्य", "bank.reserved": "आरक्षित", "bank.open": "चालू विनिमय",
    "bank.circle": "आपकी मंडली", "bank.members": "सदस्य", "bank.invite": "आमंत्रण कोड",

    "ins.eyebrow": "आपके लिए", "ins.title": "AI सुझाव", "ins.try": "मैं आज़माऊँगा", "ins.notForMe": "मेरे लिए नहीं",

    "circ.eyebrow": "मित्र समूह", "circ.title": "आपकी मंडलियाँ", "circ.create": "मंडली बनाएँ", "circ.join": "कोड से जुड़ें",
    "lb.title": "लीडरबोर्ड", "prof.title": "आपकी प्रोफ़ाइल", "prof.save": "बदलाव सहेजें",
  },
};
