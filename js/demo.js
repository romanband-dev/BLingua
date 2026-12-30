import { G, E, create, fields, day } from "./model.js";
const data = [
  [
    G,
    "Present Simple",
    "Привычки и регулярные действия. С he, she, it добавляйте <strong>-s</strong>.",
    "I run every day.|Я бегаю каждый день.|She works here.|Она работает здесь.|Do you like tea?|Ты любишь чай?",
    "Времена;Настоящее",
  ],
  [
    E,
    "Get on the bus",
    "To board a bus",
    "Сесть в автобус",
    "Используйте <b>get on</b> для автобуса, поезда или самолёта.",
    "I got on the bus this morning.|Я сел в автобус сегодня утром.|She gets on the bus every day.|Она садится в автобус каждый день.|We need to get on the bus now.|Нам нужно сесть в автобус сейчас.",
    "Транспорт;Фразовые глаголы",
  ],
  [
    G,
    "There is / There are",
    "Говорим о наличии предметов. <b>Is</b> для одного, <b>are</b> для нескольких.",
    "There is a book here.|Здесь есть книга.|There are two chairs.|Есть два стула.|Is there a bank nearby?|Рядом есть банк?",
    "Дом;Конструкции",
  ],
  [
    E,
    "Take a break",
    "To stop briefly and rest",
    "Сделать перерыв",
    "Предложите отдохнуть с помощью <strong>let’s</strong>.",
    "Let's take a break.|Давай сделаем перерыв.|I need to take a break.|Мне нужно сделать перерыв.|We took a break at noon.|Мы сделали перерыв в полдень.",
    "Работа;Отдых",
  ],
  [
    G,
    "Past Simple",
    "Завершённые события в прошлом. В вопросах после <b>did</b> ставьте начальную форму.",
    "I called yesterday.|Я звонил вчера.|She went home.|Она пошла домой.|Did you see him?|Ты видел его?",
    "Времена;Прошедшее",
  ],
  [
    E,
    "Look for",
    "To try to find",
    "Искать",
    "После <b>for</b> назовите объект поиска.",
    "I am looking for my keys.|Я ищу свои ключи.|Look for a sign.|Ищи вывеску.|What are you looking for?|Что ты ищешь?",
    "Фразовые глаголы;Дом",
  ],
  [
    G,
    "Some / Any",
    "Обычно <b>some</b> в утверждениях и предложениях, <b>any</b> в вопросах и отрицаниях.",
    "We have some milk.|У нас есть молоко.|Do you have any bread?|У тебя есть хлеб?|Would you like some tea?|Хочешь чаю?",
    "Количество;Кухня",
  ],
  [
    E,
    "Give me a hand",
    "Help me with something",
    "Помоги мне",
    "Неформальная просьба о помощи.",
    "Can you give me a hand?|Можешь мне помочь?|Give me a hand with this box.|Помоги мне с этой коробкой.|She gave me a hand.|Она мне помогла.",
    "Дом;Общение",
  ],
  [
    G,
    "Can",
    "После <b>can</b> ставьте глагол без to.",
    "I can swim.|Я умею плавать.|Can you drive?|Ты умеешь водить?|He cannot come.|Он не может прийти.",
    "Модальные глаголы",
  ],
  [
    E,
    "On my way",
    "Travelling to a destination",
    "Уже в пути",
    "Сообщите, что уже направляетесь к цели.",
    "I'm on my way.|Я уже в пути.|I'm on my way home.|Я по дороге домой.|I saw her on my way to work.|Я видел её по дороге на работу.",
    "Транспорт;Общение",
  ],
  [
    G,
    "Present Continuous",
    "Действие сейчас. <b>am / is / are + глагол с -ing</b>.",
    "I am reading.|Я сейчас читаю.|Is she sleeping?|Она сейчас спит?|They are not working.|Они сейчас не работают.",
    "Времена;Настоящее",
  ],
  [
    E,
    "No worries",
    "It is not a problem",
    "Не переживай",
    "Дружеский ответ на извинение.",
    "No worries, I can wait.|Не переживай, я могу подождать.|No worries, it's fine.|Не переживай, всё хорошо.|No worries, we have time.|Не переживай, у нас есть время.",
    "Общение",
  ],
];
export function demo() {
  return data.map(([t, ...a], i) => {
    const category = a.pop(),
      examples = a.pop(),
      desc = a.pop(),
      values = [
        ...a,
        "<p>" + desc + "</p>",
        ...examples.split("|"),
        ...(t === E
          ? [
              [
                "get ON the bus",
                "take a BREAK",
                "LOOK for",
                "give me a HAND",
                "on my WAY",
                "no WORries",
              ][(i - 1) / 2],
            ]
          : []),
        category,
      ];
    return create(t, {
      ...Object.fromEntries(fields(t).map((k, n) => [k, values[n]])),
      review_level: i >= 9 ? 10 : i % 5,
      review_next: i >= 9 ? day(30) : "",
    });
  });
}
