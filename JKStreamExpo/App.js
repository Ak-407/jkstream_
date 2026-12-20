import React, { useEffect, useState, useRef } from 'react';
import {
  Text,
  View,
  Image,
  ImageBackground,
  TextInput,
  FlatList,
  ScrollView,
  Pressable,
  StyleSheet,
  Alert,
  Share,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { File, Paths } from 'expo-file-system';
import { Screen } from './screens';
const api = require('./mobileApi');
import Ionicons from '@expo/vector-icons/Ionicons';
import exams from './exams.json';
const { origin, getRows, filter, day, today } = require('./model');

const green = '#086747',
  ink = '#102f27',
  muted = '#546e65',
  mint = '#e2f5eb',
  line = '#dae8de';
const tabs = {
  Jobs: 'briefcase',
  Updates: 'notifications',
  Saved: 'bookmark',
  Practice: 'school',
  More: 'grid',
};
const feeds = [
  'news',
  'news2',
  'gknews',
  'freejobalert',
  'community-jobs',
  'jobupdates',
  'jkssb',
  'jkpsc',
];
const updates = {
  jkssb: 'JKSSB',
  jkpsc: 'JKPSC',
  news: 'News',
  regional: 'Latest J&K',
  trending: 'Trending',
  new: 'New updates',
  latest: 'All India',
  biggest: 'Biggest vacancies',
  reminders: 'Last date reminder',
};
const jobs = ['All jobs', 'Government', 'Local', 'Closing soon'];
const stash = (name) => new File(Paths.document, 'jkstream-' + name + '.json');
function read(name, fallback) {
  try {
    const f = stash(name);
    return f.exists ? JSON.parse(f.textSync()) : fallback;
  } catch {
    return fallback;
  }
}
function write(name, x) {
  try {
    stash(name).write(JSON.stringify(x));
    return true;
  } catch {
    return false;
  }
}
async function request(path, options = {}) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 25000);
  try {
    const r = await fetch(origin + path, {
      credentials: 'omit',
      ...options,
      signal: controller.signal,
    });
    if (!r.ok) throw Error('Server unavailable');
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}
async function feed(key) {
  let all = [],
    path = '/api/' + key;
  do {
    const x = await request(path),
      batch = Array.isArray(x) ? x : x.items;
    if (!Array.isArray(batch)) throw Error('Invalid response');
    all = all.concat(batch);
    path =
      key === 'community-jobs' && Number.isSafeInteger(x.before)
        ? '/api/' + key + '?before=' + x.before
        : null;
  } while (path && all.length < 5000);
  return all;
}
const Icon = ({ name, color = green, size = 21 }) => (
  <Ionicons name={name} size={size} color={color} />
);
function Button({ label, onPress, active = false, style }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[s.button, active && s.active, style]}
    >
      <Text style={[s.bold, { color: active ? 'white' : green }]}>{label}</Text>
    </Pressable>
  );
}
function Card({ item: x, saved, toggle, showLink }) {
  const soon = x.end && x.end <= today() + 6 * day;
  return (
    <View style={s.card}>
      <View style={s.row}>
        <View style={s.square}>
          <Icon
            name={
              x.tag === 'Community'
                ? 'location-outline'
                : x.tag === 'Government'
                  ? 'business-outline'
                  : 'newspaper-outline'
            }
          />
        </View>
        <Pressable style={s.flex} onPress={() => showLink(x.url)}>
          <Text style={s.title}>{x.title}</Text>
          <Text style={s.small}>{x.org}</Text>
        </Pressable>
        <Pressable
          hitSlop={9}
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove bookmark' : 'Save listing'}
          onPress={() => toggle(x)}
        >
          <Icon name={saved ? 'bookmark' : 'bookmark-outline'} />
        </Pressable>
      </View>
      {!!x.desc && <Text style={s.small}>{x.desc}</Text>}
      <View
        style={[
          s.row,
          { borderTopWidth: 1, borderColor: line, paddingTop: 12 },
        ]}
      >
        <Text style={[s.flex, s.badge, !!soon && { color: '#ac2230' }]}>
          {x.date
            ? (x.end ? (x.end < today() ? 'Closed  ' : 'Apply by  ') : '') +
              x.date
            : x.tag}
        </Text>
        <Pressable
          hitSlop={7}
          accessibilityLabel="Share"
          onPress={() => Share.share({ message: x.title + '\n' + x.url })}
        >
          <Icon name="share-outline" size={20} />
        </Pressable>
        <Pressable onPress={() => showLink(x.url)} hitSlop={6}>
          <Text style={[s.bold, { color: green }]}>Details ›</Text>
        </Pressable>
      </View>
    </View>
  );
}
function Practice() {
  const [name, setName] = useState(''),
    [index, setIndex] = useState(0),
    [answers, setAnswers] = useState([]),
    [done, setDone] = useState(false);
  const questions = exams[name],
    q = questions?.[index];
  function reset(n) {
    setName(n);
    setAnswers([]);
    setIndex(0);
    setDone(false);
  }
  if (!name)
    return (
      <FlatList
        contentContainerStyle={s.list}
        data={Object.keys(exams)}
        keyExtractor={(x) => x}
        ListHeaderComponent={
          <View>
            <Text style={s.heading}>Mock tests</Text>
            <Text style={s.small}>
              Available offline · {Object.keys(exams).length} practice sets
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => reset(item)} style={[s.card, s.row]}>
            <View style={s.square}>
              <Icon name="school-outline" />
            </View>
            <View style={s.flex}>
              <Text style={s.title}>{item}</Text>
              <Text style={s.small}>{exams[item].length} questions</Text>
            </View>
            <Icon name="chevron-forward" />
          </Pressable>
        )}
      />
    );
  return (
    <ScrollView key={done ? 'score' : index} contentContainerStyle={s.list}>
      <Pressable onPress={() => reset('')}>
        <Text style={s.badge}>‹ All tests</Text>
      </Pressable>
      <Text style={s.heading}>{name}</Text>
      {done ? (
        <>
          <Text style={s.title}>
            Score {questions.filter((v, i) => answers[i] === v.answer).length} /{' '}
            {questions.length}
          </Text>
          <Button label="Try again" active onPress={() => reset(name)} />
          {questions.map((v, i) => (
            <View key={i} style={s.card}>
              <Text style={s.title}>{v.question}</Text>
              <Text style={s.small}>Your answer · {answers[i]}</Text>
              <Text style={s.badge}>Correct · {v.answer}</Text>
            </View>
          ))}
        </>
      ) : (
        <>
          <Text style={s.small}>
            Question {index + 1} of {questions.length}
          </Text>
          <View style={{ backgroundColor: line, borderRadius: 8 }}>
            <View
              style={{
                backgroundColor: green,
                width: ((index + 1) * 100) / questions.length + '%',
                height: 6,
                borderRadius: 8,
              }}
            />
          </View>
          <Text style={s.title}>{q.question}</Text>
          {q.options.map((x, i) => (
            <Button
              key={i}
              active={answers[index] === x}
              label={x}
              onPress={() => {
                const a = answers.slice();
                a[index] = x;
                setAnswers(a);
              }}
            />
          ))}
          <View style={s.row}>
            {index > 0 && (
              <Button label="Back" onPress={() => setIndex(index - 1)} />
            )}
            {answers[index] != null && (
              <Button
                label={
                  index === questions.length - 1 ? 'Finish test' : 'Next →'
                }
                active
                style={s.flex}
                onPress={() =>
                  index === questions.length - 1
                    ? setDone(true)
                    : setIndex(index + 1)
                }
              />
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}
function More({ openScreen, username, showLink }) {
  const [links, setLinks] = useState([]);
  const [question, setQuestion] = useState(''),
    [messages, setMessages] = useState([]),
    [busy, setBusy] = useState(false);
  async function ask() {
    const prompt = question.trim();
    if (!prompt || busy) return;
    setBusy(true);
    try {
      const data = await request('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: prompt, history: messages.slice(-6) }),
      });
      if (!data.response) throw Error();
      setLinks(
        (data.boards || [])
          .flatMap((board) => board.items || [])
          .filter((x) => api.publicUrl(x.link)),
      );
      setMessages([
        ...messages,
        { role: 'user', content: prompt },
        { role: 'assistant', content: data.response },
      ]);
      setQuestion('');
    } catch {
      Alert.alert('StreamChat unavailable', 'Please try again later.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <KeyboardAvoidingView
      style={s.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.list}
      >
        <Text style={s.heading}>StreamChat</Text>
        <View style={s.card}>
          <TextInput
            multiline
            style={s.input}
            value={question}
            onChangeText={setQuestion}
            placeholderTextColor={muted}
            placeholder="Ask about jobs or exams…"
            maxLength={3000}
          />
          <Button
            active
            label={busy ? 'Asking…' : 'Send question'}
            onPress={ask}
          />
        </View>
        {messages.length > 0 && (
          <View style={s.card}>
            <Text style={s.title}>{messages[messages.length - 2].content}</Text>
            <Text selectable style={s.body}>
              {messages[messages.length - 1].content}
            </Text>
            {links.map((x) => (
              <Button
                key={x.link}
                label={x.title}
                onPress={() => showLink(x.link)}
              />
            ))}
            <Button
              label="Clear chat"
              onPress={() => {
                setMessages([]);
                setLinks([]);
              }}
            />
          </View>
        )}
        <Text style={s.title}>Career tools</Text>
        {[
          [
            username ? 'Account · ' + username : 'Sign in or register',
            'person-outline',
            'account',
          ],
          ['Resume analysis', 'document-text-outline', 'resume'],
          ['Post a local job', 'add-circle-outline', 'post'],
          ['Browse by district', 'location-outline', 'district'],
          ['Upload an exam notice', 'cloud-upload-outline', 'notice'],
          ['News & resources', 'globe-outline', 'news'],
        ].map(([label, sym, name]) => (
          <Pressable
            key={name}
            style={[s.card, s.row]}
            onPress={() => openScreen(name)}
          >
            <Icon name={sym} />
            <Text style={[s.title, s.flex]}>{label}</Text>
            <Icon name="chevron-forward" size={17} />
          </Pressable>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
function Main() {
  const [route, navigate] = useState(null),
    [username, setUsername] = useState(null);
  function openScreen(name) {
    if (name === 'news') {
      setQuery('');
      setTab('Updates');
      setCategory('news');
      return;
    }
    navigate({ name });
  }
  function showLink(url) {
    const id = api.localId(url);
    if (id) navigate({ name: 'listing', id, url });
    else if (api.publicUrl(url)) navigate({ name: 'article', url });
    else Alert.alert('This link is unavailable.');
  }
  function chooseDistrict(place) {
    navigate(null);
    setTab('Jobs');
    setQuery(place);
    setCategory('Local');
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }
  function published(id) {
    setTab('Jobs');
    setCategory('Local');
    setQuery('');
    refresh();
    const url = origin + '/job-posting?listing=' + id + '#job-' + id;
    showLink(url);
    Alert.alert(
      'Job published',
      'Your listing is now available under Local jobs.',
    );
  }

  const [tab, setTab] = useState('Jobs'),
    [category, setCategory] = useState('All jobs'),
    [query, setQuery] = useState(''),
    [data, setData] = useState(() => read('feeds', {})),
    [saved, setSaved] = useState(() => read('saved', [])),
    [busy, setBusy] = useState(false),
    [warning, setWarning] = useState('');
  const loading = useRef(false),
    list = useRef(null);
  async function refresh() {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    const result = await Promise.allSettled(feeds.map(feed)),
      next = read('feeds', {});
    let errors = 0;
    result.forEach((x, i) => {
      if (x.status === 'fulfilled') next[feeds[i]] = x.value;
      else errors++;
    });
    setData(next);
    const stored = write('feeds', next);
    setWarning(
      errors
        ? 'Some feeds unavailable. Showing saved data where possible.'
        : stored
          ? ''
          : 'Could not cache listings.',
    );
    setBusy(false);
    loading.current = false;
  }
  useEffect(() => {
    let active = true;
    api
      .session()
      .then((r) => {
        if (active) setUsername(r.username);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 300000);
    return () => clearInterval(timer);
  }, []);
  function toggle(x) {
    const next = saved.some((j) => j.url === x.url)
      ? saved.filter((j) => j.url !== x.url)
      : [x, ...saved];
    if (write('saved', next)) setSaved(next);
    else Alert.alert('Could not save bookmark');
  }
  function change(t) {
    if (tab === t) return;
    setTab(t);
    setCategory(t === 'Updates' ? 'jkssb' : 'All jobs');
    setQuery('');
  }
  const rows = filter(tab === 'Saved' ? saved : getRows(data, category), query);
  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="dark" />
      {route && (
        <Screen
          key={route.name}
          route={route}
          close={() => navigate(null)}
          onAccount={setUsername}
          onPosted={published}
          onDistrict={chooseDistrict}
        />
      )}
      <View style={[s.row, s.header]}>
        <Image
          source={require('./assets/logo.png')}
          style={{ width: 40, height: 40 }}
        />
        <Text style={[s.heading, s.flex]}>
          JK <Text style={{ color: green }}>Stream</Text>
        </Text>
        <Pressable
          accessibilityLabel="Refresh feeds"
          hitSlop={8}
          onPress={refresh}
        >
          {busy ? (
            <ActivityIndicator color={green} />
          ) : (
            <Icon name="refresh-outline" />
          )}
        </Pressable>
        <Pressable
          style={s.square}
          accessibilityLabel="Account"
          onPress={() => openScreen('account')}
        >
          {username ? (
            <Text style={s.badge}>{username.slice(0, 2).toUpperCase()}</Text>
          ) : (
            <Icon name="person-outline" />
          )}
        </Pressable>
      </View>
      <View style={s.flex}>
        {tab === 'Practice' ? (
          <Practice />
        ) : tab === 'More' ? (
          <More
            openScreen={openScreen}
            username={username}
            showLink={showLink}
          />
        ) : (
          <FlatList
            key={tab}
            ref={list}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.list}
            data={rows}
            keyExtractor={(x, i) => x.url + i}
            refreshing={busy}
            onRefresh={refresh}
            ListHeaderComponent={
              <View style={{ gap: 12 }}>
                {tab === 'Jobs' ? (
                  <ImageBackground
                    imageStyle={{ borderRadius: 22 }}
                    source={require('./assets/lake.jpg')}
                  >
                    <View style={s.hero}>
                      <Text
                        style={{
                          color: '#dcfff0',
                          fontSize: 12,
                          letterSpacing: 1.6,
                          fontWeight: '700',
                        }}
                      >
                        JAMMU &amp; KASHMIR
                      </Text>
                      <Text style={s.big}>
                        Find your next{'\n'}opportunity.
                      </Text>
                    </View>
                  </ImageBackground>
                ) : (
                  <Text style={s.heading}>
                    {tab === 'Updates' ? 'Job updates' : 'Saved on this device'}
                  </Text>
                )}
                <View style={[s.row, s.search]}>
                  <Icon name="search-outline" />
                  <TextInput
                    style={[s.input, s.flex]}
                    placeholder={
                      tab === 'Jobs'
                        ? 'Role, district or qualification'
                        : 'Search here'
                    }
                    placeholderTextColor={muted}
                    value={query}
                    onChangeText={setQuery}
                    clearButtonMode="while-editing"
                  />
                  {!!query && (
                    <Pressable
                      onPress={() => setQuery('')}
                      accessibilityLabel="Clear"
                    >
                      <Icon name="close-circle" />
                    </Pressable>
                  )}
                </View>
                {tab !== 'Saved' && (
                  <View style={[s.row, { flexWrap: 'wrap', gap: 7 }]}>
                    {(tab === 'Jobs' ? jobs : Object.keys(updates)).map((k) => (
                      <Button
                        key={k}
                        active={k === category}
                        label={tab === 'Jobs' ? k : updates[k]}
                        style={[
                          s.chip,
                          k === 'biggest' && {
                            backgroundColor:
                              k === category ? '#b73848' : '#ffdede',
                          },
                          k === 'reminders' && {
                            backgroundColor:
                              k === category ? '#aa101b' : '#ffe9e8',
                          },
                        ]}
                        onPress={() => {
                          if (k === 'Local') return openScreen('district');
                          setCategory(k);
                          setQuery('');
                        }}
                      />
                    ))}
                  </View>
                )}
                {category === 'Local' && (
                  <Button
                    label="Post a job +"
                    onPress={() => openScreen('post')}
                  />
                )}
                {tab === 'Updates' && (
                  <Text style={s.title}>
                    {['jkssb', 'jkpsc'].includes(category)
                      ? category.toUpperCase()
                      : category === 'news'
                        ? 'News & resources'
                        : ['regional', 'new', 'trending'].includes(category)
                          ? 'Jammu & Kashmir'
                          : 'All India'}
                  </Text>
                )}
                {!!warning && <Text style={s.small}>{warning}</Text>}
                <Text style={s.small}>
                  {rows.length} results · Pull down to refresh
                </Text>
              </View>
            }
            ListEmptyComponent={
              <View style={s.card}>
                <Text style={s.body}>
                  {busy
                    ? 'Loading listings…'
                    : tab === 'Saved' && !query
                      ? 'Bookmark a job or notice to keep it here.'
                      : 'No results. Try a different filter or refresh.'}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <Card
                item={item}
                saved={saved.some((j) => j.url === item.url)}
                toggle={toggle}
                showLink={showLink}
              />
            )}
          />
        )}
      </View>
      <View style={s.nav}>
        {Object.entries(tabs).map(([k, sym]) => (
          <Pressable
            key={k}
            onPress={() => change(k)}
            accessibilityRole="tab"
            accessibilityState={{ selected: k === tab }}
            style={[s.tab, k === tab && { backgroundColor: mint }]}
          >
            <Icon
              name={k === tab ? sym : sym + '-outline'}
              color={k === tab ? green : muted}
            />
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: k === tab ? green : muted,
              }}
            >
              {k}
            </Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  header: {
    paddingHorizontal: 17,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: line,
    gap: 14,
  },
  list: {
    padding: 16,
    gap: 12,
    backgroundColor: '#f5f9f6',
    flexGrow: 1,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: line,
    gap: 12,
  },
  hero: {
    backgroundColor: '#073d32a0',
    padding: 20,
    borderRadius: 22,
    gap: 10,
  },
  big: {
    color: 'white',
    fontWeight: '800',
    fontSize: 30,
    lineHeight: 35,
    letterSpacing: -1,
  },
  heading: { fontSize: 23, fontWeight: '800', color: ink, letterSpacing: -0.7 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: ink },
  small: { fontSize: 13, lineHeight: 19, color: muted, marginTop: 3 },
  body: { fontSize: 15, lineHeight: 23, color: ink },
  bold: { fontSize: 14, fontWeight: '700', lineHeight: 19, color: ink },
  badge: { fontSize: 13, color: green, fontWeight: '700' },
  square: {
    height: 41,
    width: 41,
    borderRadius: 13,
    backgroundColor: mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    backgroundColor: mint,
    padding: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  active: { backgroundColor: green },
  chip: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 24 },
  input: { fontSize: 16, color: ink, minHeight: 46, padding: 4 },
  search: {
    paddingHorizontal: 13,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: line,
    borderRadius: 15,
  },
  nav: {
    flexDirection: 'row',
    padding: 6,
    borderTopWidth: 1,
    borderColor: line,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 13,
    gap: 4,
  },
});
