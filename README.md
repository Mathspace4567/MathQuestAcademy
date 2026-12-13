# MathQuest Academy

An interactive math quiz, study companion, multiplayer duel, and live classroom web application built as a self-contained single-file app (index.html) with Firebase Authentication and Cloud Firestore.
Features

    Year 1–12 Study Buddies & Mascot

        Custom Pi the Math Owl SVG logo and dedicated study buddies for every year group from Year 1 through Year 12.

        Step-by-step hints and interactive study chat powered by free-tier AI models when configured, with built-in offline math explanations as a fallback.

    Adaptive Math Curriculum (Years 1–12)

        Procedural question generation across 10 math sections: Mixed Challenge, Addition & Subtraction, Times Tables & Multiplication, Division & Factors, Fractions & Percentages, Angles & Geometry (with dynamic SVG diagrams), Algebra & Equations, Trigonometry, Probability & Statistics, and Calculus & Functions.

        Adjustable difficulty (Easy, Medium, Hard), input modes (Multiple Choice and Typed Answer), optional countdown timer, and a 2-second penalty cooldown on incorrect answers.

    XP Quest, Coins & Live Class Characters

        Earn XP and Coins by solving problems, winning duels, and completing XP Quest milestones.

        Unlock and equip characters in the Profile & Quest view to display alongside your name in live classes.

    1v1 Same-Grade Duels & Live Class Arena

        1v1 Grade Duel: Match with players in the same year group via Firestore or practice against a year-group bot.

        Live Class Mode: Teachers or hosts can create live rooms with a 6-digit join code, advance rounds, and view live leaderboards and podium results in a full-screen arena.

Project Structure
Plaintext

.
└── index.html      # Complete single-file web application (UI, styles, quiz engine & multiplayer)

Setup & Deployment

    Host index.html: Open index.html locally in a browser or deploy it to any static hosting service (such as Vercel, Netlify, or Cloudflare Pages).

    Firebase Configuration:

        Create a project in the Firebase Console and update firebaseConfig inside index.html.

        Enable Email/Password sign-in under Authentication.

        Create a Cloud Firestore database for user profiles, 1v1 matchmaking, and live classroom rooms.

