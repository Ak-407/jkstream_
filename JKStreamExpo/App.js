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
  Modal,
  Keyboard,
  Share,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { File, Paths } from 'expo-file-system';
import { WebView } from 'react-native-webview';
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
  Chat: 'chatbubbles',
  More: 'grid',
  Preview: 'layers',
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
  news: 'News',
  jkssb: 'JKSSB',
  jkpsc: 'JKPSC',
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
function NewsCard({ item: x, saved, toggle, showLink }) {
  const images = [...new Set([x.thumb, x.photo].filter(Boolean))];
  const [attempt, retry] = useState(0);
  const [loaded, ready] = useState(false);
  const source = images[attempt];
  return (
    <View style={s.story}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={x.title}
        style={s.storyRow}
        onPress={() => showLink(x.url)}
      >
        <View style={s.thumbnail}>
          {!loaded && <Icon name="newspaper-outline" size={32} />}
          {!!source && (
            <Image
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              source={{ uri: source }}
              onLoad={() => ready(true)}
              onError={() => {
                ready(false);
                retry(attempt + 1);
              }}
            />
          )}
        </View>
        <View style={[s.flex, { gap: 5 }]}>
          <Text style={s.badge} numberOfLines={1}>
            {x.org}
          </Text>
          <Text style={s.title} numberOfLines={4}>
            {x.title}
          </Text>
          {!!x.date && (
            <Text style={s.small} numberOfLines={1}>
              {x.date}
            </Text>
          )}
        </View>
      </Pressable>
      <View style={[s.row, s.storyActions]}>
        <Pressable hitSlop={6} style={s.flex} onPress={() => showLink(x.url)}>
          <Text style={[s.bold, { color: green }]}>Details ›</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share"
          style={s.storyButton}
          onPress={() => Share.share({ message: x.title + '\n' + x.url })}
        >
          <Icon name="share-outline" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove bookmark' : 'Save listing'}
          style={s.storyButton}
          onPress={() => toggle(x)}
        >
          <Icon name={saved ? 'bookmark' : 'bookmark-outline'} />
        </Pressable>
      </View>
    </View>
  );
}
function Card({ item: x, saved, toggle, showLink }) {
  if (x.tag === 'News')
    return (
      <NewsCard
        key={[x.url, x.photo, x.thumb].join('|')}
        item={x}
        saved={saved}
        toggle={toggle}
        showLink={showLink}
      />
    );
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
function Chat({ showLink, messages, setMessages, pending, setPending }) {
  const [question, setQuestion] = useState('');
  const scroll = useRef(null);
  async function ask(value) {
    const prompt = value.trim();
    if (!prompt || pending) return;
    Keyboard.dismiss();
    setPending(prompt);
    setQuestion('');
    try {
      const data = await request('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          history: messages
            .slice(-6)
            .map(({ role, content }) => ({ role, content })),
        }),
      });
      if (!data.response) throw Error();
      const links = (data.boards || [])
        .flatMap((b) => (b.items || []).map((x) => ({ ...x, board: b.name })))
        .filter((x) => api.publicUrl(x.link));
      const content = links.length
        ? 'Here are the latest notices. Tap a title to read it here.'
        : data.response;
      setMessages([
        ...messages,
        { role: 'user', content: prompt },
        { role: 'assistant', content, links },
      ]);
    } catch {
      setQuestion(prompt);
      Alert.alert(
        'StreamChat unavailable',
        'Please try sending your question again.',
      );
    } finally {
      setPending('');
    }
  }
  return (
    <KeyboardAvoidingView
      style={[s.flex, { backgroundColor: '#f5f9f6' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[s.row, s.chatHead]}>
        <View style={s.square}>
          <Icon name="chatbubbles-outline" />
        </View>
        <View style={s.flex}>
          <Text style={s.heading}>StreamChat</Text>
          <Text style={s.small}>Jobs, exams and notifications</Text>
        </View>
        {messages.length > 0 && (
          <Pressable
            disabled={!!pending}
            accessibilityLabel="Clear chat"
            hitSlop={10}
            onPress={() => setMessages([])}
          >
            <Icon name="trash-outline" />
          </Pressable>
        )}
      </View>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.list}
        onContentSizeChange={() =>
          scroll.current?.scrollToEnd({ animated: true })
        }
      >
        {!messages.length && !pending && (
          <>
            <View style={s.welcome}>
              <View style={s.chatMark}>
                <Icon name="chatbubble-ellipses" size={30} color="white" />
              </View>
              <Text style={[s.heading, { color: 'white' }]}>
                What can I help you find?
              </Text>
              <Text style={[s.body, { color: '#d1f5e5' }]}>
                Ask about a vacancy or choose an exam board to see its latest
                notices.
              </Text>
            </View>
            <Text style={[s.badge, { marginTop: 6 }]}>Quick questions</Text>
            {[
              'Latest JKSSB notices',
              'Latest JKPSC notices',
              'How do I prepare for an interview?',
            ].map((q) => (
              <Pressable
                key={q}
                accessibilityRole="button"
                onPress={() => ask(q)}
                style={[s.card, s.row]}
              >
                <Text style={[s.bold, s.flex]}>{q}</Text>
                <Icon name="arrow-up-outline" size={18} />
              </Pressable>
            ))}
          </>
        )}
        {messages.map((msg, i) => (
          <View
            key={i}
            style={[
              s.bubble,
              msg.role === 'user' ? s.userBubble : s.replyBubble,
            ]}
          >
            <Text
              selectable
              style={[s.body, msg.role === 'user' && { color: 'white' }]}
            >
              {msg.content}
            </Text>
            {msg.links?.map((item, index) => (
              <Pressable
                key={index}
                style={s.notice}
                accessibilityRole="button"
                onPress={() => showLink(item.link)}
              >
                <Text style={s.badge}>
                  {[item.board, item.date].filter(Boolean).join(' · ')}
                </Text>
                <Text style={s.bold}>{item.title} ›</Text>
              </Pressable>
            ))}
          </View>
        ))}
        {!!pending && (
          <>
            <View style={[s.bubble, s.userBubble]}>
              <Text style={[s.body, { color: 'white' }]}>{pending}</Text>
            </View>
            <View style={s.row}>
              <ActivityIndicator color={green} />
              <Text style={s.small}>Checking your question…</Text>
            </View>
          </>
        )}
      </ScrollView>
      <View style={[s.row, s.composer]}>
        <TextInput
          style={[s.input, s.flex, { maxHeight: 120 }]}
          multiline
          maxLength={3000}
          editable={!pending}
          value={question}
          onChangeText={setQuestion}
          placeholder="Ask about jobs or exams…"
          placeholderTextColor={muted}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send question"
          disabled={!question.trim() || !!pending}
          style={[
            s.square,
            { backgroundColor: question.trim() && !pending ? green : mint },
          ]}
          onPress={() => ask(question)}
        >
          <Icon
            name="arrow-up"
            color={question.trim() && !pending ? 'white' : green}
          />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
function More({ openScreen, username }) {
  const tools = [
    [
      username ? 'Account · ' + username : 'Sign in or register',
      'person-outline',
      'account',
    ],
    ['Mock tests', 'school-outline', 'practice'],
    ['Resume analysis', 'document-text-outline', 'resume'],
    ['News & resources', 'newspaper-outline', 'news'],
    ['Post a local job', 'add-circle-outline', 'post'],
    ['Browse by district', 'location-outline', 'district'],
    ['Upload an exam notice', 'cloud-upload-outline', 'notice'],
  ];
  return (
    <ScrollView contentContainerStyle={s.list}>
      <Text style={s.heading}>Career tools</Text>
      {tools.map(([label, icon, name]) => (
        <Pressable
          accessibilityRole="button"
          key={name}
          onPress={() => openScreen(name)}
          style={[s.card, s.row, { paddingVertical: 12 }]}
        >
          <View style={s.square}>
            <Icon name={icon} />
          </View>
          <Text style={[s.title, s.flex]}>{label}</Text>
          <Icon name="chevron-forward" size={17} />
        </Pressable>
      ))}
    </ScrollView>
  );
}
// Keep the same local document mounted across tab switches. Only feature IDs persist.
function CareerPreview({ visible, showLink }) {
  const [pdf, setPdf] = useState(null);
  const [source, setSource] = useState(null);
  const [failed, setFailed] = useState(false);
  function loadPreview() {
    const saved = read('preview-picks-v1', []);
    const picks = Array.isArray(saved)
      ? saved.filter(Number.isSafeInteger)
      : [];
    setFailed(false);
    setSource({
      html: require('./preview.generated').replace(
        '@@PICKS@@',
        JSON.stringify(picks),
      ),
    });
  }
  useEffect(() => {
    if (visible && !source) loadPreview();
  }, [visible, source]);
  function message(event) {
    try {
      const { action, data } = JSON.parse(event.nativeEvent.data);
      if (
        action === 'save' &&
        Array.isArray(data) &&
        data.length <= 100 &&
        data.every(Number.isSafeInteger)
      ) {
        if (!write('preview-picks-v1', data))
          Alert.alert(
            'Could not save picks',
            'Share your list before closing the app.',
          );
      } else if (
        action === 'share' &&
        typeof data === 'string' &&
        data.length < 4096
      ) {
        Share.share({ message: data }).catch(() =>
          Alert.alert('Could not open sharing'),
        );
      } else if (
        action === 'link' &&
        api.publicUrl(data) &&
        [
          'www.jkssb.nic.in',
          'jkpsc.nic.in',
          'gate2026.iitg.ac.in',
          'scholarships.gov.in',
          'internship.aicte-india.org',
          'www.pib.gov.in',
          'www.isro.gov.in',
          'www.icc-cricket.com',
        ].includes(new URL(data).hostname)
      ) {
        showLink(data);
      } else if (
        action === 'pdf' &&
        typeof data === 'string' &&
        data.length < 7000000 &&
        /^JVBERi[A-Za-z0-9+/]*={0,2}$/.test(data)
      ) {
        setPdf({
          html: require('./reader.generated').replace('@@DOCUMENT@@', data),
        });
      }
    } catch {
      Alert.alert('Unable to complete this preview action.');
    }
  }
  if (!source) return null;
  return (
    <View
      style={visible ? s.flex : { display: 'none' }}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      {failed ? (
        <Pressable
          onPress={loadPreview}
          style={s.square}
          accessibilityLabel="Reload preview"
        >
          <Icon name="refresh-outline" />
        </Pressable>
      ) : (
        <WebView
          source={source}
          originWhitelist={['*']}
          onMessage={message}
          onShouldStartLoadWithRequest={(request) =>
            request.url === 'about:blank'
          }
          onError={() => setFailed(true)}
          onRenderProcessGone={() => setFailed(true)}
          onContentProcessDidTerminate={() => setFailed(true)}
          allowFileAccess={false}
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows={false}
          style={{ backgroundColor: '#f6f9f6' }}
        />
      )}
      {pdf && (
        <Modal
          visible
          onRequestClose={() => setPdf(null)}
          animationType="slide"
        >
          <SafeAreaView style={s.screen}>
            <Pressable
              onPress={() => setPdf(null)}
              style={[s.row, s.chatHead]}
              accessibilityLabel="Close sample CV"
            >
              <Icon name="chevron-back" />
              <Text style={s.bold}>Sample CV</Text>
            </Pressable>
            <WebView
              originWhitelist={['*']}
              source={pdf}
              onShouldStartLoadWithRequest={(request) =>
                request.url === 'about:blank'
              }
              allowFileAccess={false}
            />
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}

function Main() {
  const [messages, setMessages] = useState([]);
  const [pending, setPending] = useState('');
  const [route, navigate] = useState(null),
    [username, setUsername] = useState(null);
  function openScreen(name) {
    if (name === 'news') {
      list.current?.scrollToOffset({ offset: 0, animated: false });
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
    const result = await Promise.allSettled(
        feeds.map(async (key) => {
          const batch = await feed(key);
          if (['news', 'news2', 'gknews'].includes(key) && batch.length) {
            setData((prev) => ({ ...prev, [key]: batch }));
          }
          return batch;
        }),
      ),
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
    if (t === 'Updates') return openScreen('news');
    if (tab === t) return;
    setTab(t);
    setCategory('All jobs');
    setQuery('');
  }
  const rows = filter(tab === 'Saved' ? saved : getRows(data, category), query);
  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="dark" />
      {route?.name === 'practice' ? (
        <Modal
          animationType="slide"
          visible
          onRequestClose={() => navigate(null)}
        >
          <SafeAreaView style={s.screen}>
            <Pressable
              accessibilityLabel="Back to career tools"
              style={[s.row, s.chatHead]}
              onPress={() => navigate(null)}
            >
              <Icon name="chevron-back" />
              <Text style={[s.bold, { color: green }]}>Career tools</Text>
            </Pressable>
            <Practice />
          </SafeAreaView>
        </Modal>
      ) : (
        route && (
          <Screen
            key={route.name}
            route={route}
            close={() => navigate(null)}
            onAccount={setUsername}
            onPosted={published}
            onDistrict={chooseDistrict}
          />
        )
      )}
      <View style={[s.row, s.header]}>
        <Image
          source={require('./assets/logo.png')}
          style={{ width: 40, height: 40 }}
        />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[s.heading, s.flex]}
        >
          JK <Text style={{ color: green }}>Stream</Text>
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open news"
          onPress={() => openScreen('news')}
          style={[
            s.row,
            {
              backgroundColor: mint,
              borderRadius: 14,
              paddingHorizontal: 10,
              paddingVertical: 9,
              gap: 5,
            },
          ]}
        >
          <Icon name="newspaper-outline" size={16} />
          <Text style={s.badge}>News</Text>
        </Pressable>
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
        <CareerPreview visible={tab === 'Preview'} showLink={showLink} />
        {tab === 'Preview' ? null : tab === 'Chat' ? (
          <Chat
            showLink={showLink}
            messages={messages}
            setMessages={setMessages}
            pending={pending}
            setPending={setPending}
          />
        ) : tab === 'More' ? (
          <More openScreen={openScreen} username={username} />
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
                    {tab === 'Updates'
                      ? category === 'news'
                        ? 'News & resources'
                        : 'Job updates'
                      : 'Saved on this device'}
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
                {tab === 'Updates' && category !== 'news' && (
                  <Text style={s.title}>
                    {['jkssb', 'jkpsc'].includes(category)
                      ? category.toUpperCase()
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
              numberOfLines={1}
              adjustsFontSizeToFit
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
  story: {
    borderWidth: 1,
    borderColor: line,
    borderRadius: 18,
    backgroundColor: 'white',
    overflow: 'hidden',
  },
  storyRow: {
    flexDirection: 'row',
    padding: 13,
    gap: 14,
    alignItems: 'center',
  },
  storyActions: {
    borderTopWidth: 1,
    borderColor: line,
    paddingHorizontal: 14,
    paddingVertical: 2,
    gap: 6,
  },
  storyButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnail: {
    width: '32%',
    aspectRatio: 1,
    backgroundColor: mint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 12,
  },
  chatHead: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderColor: line,
    backgroundColor: 'white',
  },
  chatMark: {
    backgroundColor: '#ffffff25',
    alignItems: 'center',
    justifyContent: 'center',
    width: 50,
    height: 50,
    borderRadius: 16,
  },
  welcome: {
    gap: 12,
    padding: 22,
    borderRadius: 22,
    backgroundColor: '#06543f',
  },
  composer: {
    backgroundColor: 'white',
    marginHorizontal: 14,
    marginBottom: 10,
    padding: 8,
    paddingLeft: 13,
    borderRadius: 20,
    borderColor: line,
    borderWidth: 1,
  },
  bubble: { padding: 15, gap: 10, maxWidth: '92%', borderRadius: 18 },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: green,
    borderBottomRightRadius: 4,
  },
  replyBubble: {
    alignSelf: 'flex-start',
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: line,
    borderBottomLeftRadius: 4,
  },
  notice: {
    gap: 4,
    borderTopWidth: 1,
    borderColor: line,
    paddingTop: 12,
    paddingBottom: 5,
  },
  header: {
    paddingHorizontal: 17,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: line,
    gap: 10,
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
