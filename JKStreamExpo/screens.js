import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  ScrollView,
  Modal,
  ActivityIndicator,
  Share,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Picker from 'expo-document-picker';
import { WebView } from 'react-native-webview';
const api = require('./mobileApi');

const green = '#086747',
  muted = '#536c61',
  ink = '#102f27',
  line = '#d9e7df',
  mint = '#e3f5ea';
const names = {
  account: 'Account',
  post: 'Post a local job',
  resume: 'Resume analysis',
  notice: 'Read an exam notice',
  listing: 'Local job',
  district: 'Browse by district',
  article: 'Job details',
};
const fields = [
  ['title', 'Job title', 100],
  ['occupation', 'Occupation', 100],
  ['region', 'State or union territory'],
  ['job_location', 'District or city', 60],
  ['job_type', 'Employment type'],
  ['salary', 'Monthly pay in ₹', 50],
  ['experience', 'Experience', 50],
  ['functional_area', 'Industry', 100],
  ['eligibility', 'Eligibility', 100],
  ['skills', 'Skills', 1000],
  ['detail', 'Description and how to apply', 3000],
];
function Button({ children, press, light, disabled }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        s.button,
        light && { backgroundColor: mint },
        (pressed || disabled) && { opacity: 0.65 },
      ]}
    >
      <Text style={[s.action, light && { color: green }]}>{children}</Text>
    </Pressable>
  );
}
function Field({ title, secret, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{title}</Text>
      <View style={s.field}>
        <TextInput
          accessibilityLabel={title}
          style={[
            s.input,
            props.multiline && { minHeight: 92, textAlignVertical: 'top' },
          ]}
          secureTextEntry={secret && !visible}
          placeholderTextColor={muted}
          {...props}
        />
        {secret && (
          <Pressable
            hitSlop={8}
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            onPress={() => setVisible(!visible)}
          >
            <Ionicons
              color={green}
              name={visible ? 'eye-off-outline' : 'eye-outline'}
              size={22}
            />
          </Pressable>
        )}
      </View>
    </View>
  );
}
function ErrorText({ value }) {
  return value ? (
    <Text accessibilityRole="alert" style={s.error}>
      {value}
    </Text>
  ) : null;
}
function Account({ state, setState, onAccount, posting }) {
  const [register, switchMode] = useState(false),
    [user, setUser] = useState(''),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [pending, wait] = useState(false);
  const logout = !!state.username;
  async function send() {
    if (pending) return;
    if (!logout && (!user.trim() || !password || (register && !email.trim())))
      return setError('Please fill in all fields.');
    if (
      register &&
      !logout &&
      (!/^[a-zA-Z0-9._-]{3,50}$/.test(user.trim()) || password.length < 8)
    )
      return setError(
        'Use 3–50 letters, numbers, dots, underscores or dashes for your username and at least 8 characters for your password.',
      );
    setError('');
    wait(true);
    try {
      const result = await api.account(
        logout ? 'logout' : register ? 'register' : 'login',
        logout
          ? {}
          : {
              username: user.trim(),
              password,
              ...(register ? { email: email.trim() } : {}),
            },
      );
      setPassword('');
      setUser('');
      setEmail('');
      switchMode(false);
      setState(result);
      onAccount(result.username);
    } catch (e) {
      setError(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <View style={s.panel}>
      <View style={s.mark}>
        <Ionicons name="person-outline" color={green} size={28} />
      </View>
      <Text style={s.title}>
        {logout
          ? state.username
          : register
            ? 'Create an account'
            : 'Welcome back'}
      </Text>
      <Text style={s.note}>
        {logout
          ? 'Signed in to JK Stream'
          : posting
            ? 'Sign in to publish your job opening.'
            : 'Use your existing JK Stream account.'}
      </Text>
      {!logout && (
        <>
          <Field
            title={register ? 'Username' : 'Email or username'}
            value={user}
            onChangeText={setUser}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={register ? 50 : 120}
          />
          {register && (
            <Field
              title="Email address"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoComplete="email"
              autoCorrect={false}
              autoCapitalize="none"
              maxLength={120}
            />
          )}
          <Field
            title="Password"
            secret
            value={password}
            autoComplete={register ? 'new-password' : 'current-password'}
            onChangeText={setPassword}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={128}
            onSubmitEditing={send}
          />
        </>
      )}
      <ErrorText value={error} />
      <Button disabled={pending} press={send}>
        {pending
          ? 'Please wait…'
          : logout
            ? 'Sign out'
            : register
              ? 'Create account'
              : 'Sign in'}
      </Button>
      {!logout && (
        <Button
          light
          disabled={pending}
          press={() => {
            switchMode(!register);
            setError('');
            setPassword('');
          }}
        >
          {register ? 'Use existing account' : 'Create an account'}
        </Button>
      )}
    </View>
  );
}
function Choice({ options, value, select, title }) {
  const [expanded, show] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{title}</Text>
      <Button press={() => show(!expanded)} light>
        {value} ▾
      </Button>
      {expanded &&
        options.map((x) => (
          <Pressable
            accessibilityRole="button"
            style={s.option}
            key={x}
            onPress={() => {
              select(x);
              show(false);
            }}
          >
            <Text style={s.body}>{x}</Text>
          </Pressable>
        ))}
    </View>
  );
}
function Values({ values }) {
  return (
    <View style={s.panel}>
      {values.featured_until * 1000 > Date.now() && (
        <Text style={{ color: '#865108', fontWeight: '800' }}>★ Featured</Text>
      )}
      {fields.map(([key, label]) =>
        values[key] ? (
          <View key={key}>
            <Text style={s.note}>{label}</Text>
            <Text selectable style={s.body}>
              {values[key]}
            </Text>
          </View>
        ) : null,
      )}
    </View>
  );
}
function Plans({ posting, selected, select }) {
  if (!posting) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.label}>One payment per job</Text>
      {posting.plans.map((plan) => {
        const active = plan.code === selected;
        return (
          <Pressable
            key={plan.code}
            disabled={!select}
            accessibilityRole={select ? 'radio' : undefined}
            accessibilityState={select ? { checked: active } : undefined}
            onPress={() => select(plan.code)}
            style={[
              s.panel,
              {
                padding: 14,
                gap: 6,
                borderColor: active ? green : line,
                backgroundColor: active ? mint : 'white',
              },
            ]}
          >
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              {!!select && (
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={green}
                />
              )}
              <Text style={[s.label, { flex: 1 }]}>
                {plan.code === 'featured' ? '★ ' : ''}
                {plan.name}
              </Text>
              <Text style={{ color: green, fontWeight: '800', fontSize: 19 }}>
                ₹{plan.price}
              </Text>
            </View>
            <Text style={s.note}>{plan.summary}</Text>
          </Pressable>
        );
      })}
      <Text style={s.note}>
        {!posting.available
          ? 'Checkout is temporarily closed. You can save a private draft.'
          : posting.test
            ? 'Test mode · No real charge.'
            : 'Razorpay checkout · No recurring fees.'}{' '}
        Applying is free.
      </Text>
    </View>
  );
}
function Post({ state, setState, finished, goTop, onAccount }) {
  const [form, change] = useState({
      region: 'Jammu & Kashmir',
      job_type: 'Full-time',
      plan: 'standard',
    }),
    [step, next] = useState(0),
    [draft, save] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const visible = step === 0 ? fields.slice(0, 6) : fields.slice(6);
  const posting = state.posting;
  if (!posting)
    return (
      <Text style={s.note}>
        Posting is temporarily unavailable. Reopen this screen to refresh.
      </Text>
    );
  function move(i) {
    next(i);
    fail('');
    goTop();
  }
  function receive(result) {
    if (result.state === 'published' && result.id) return finished(result.id);
    save(result);
    goTop();
  }
  async function advance(action) {
    if (busy) return;
    if (!draft && step < 2) {
      const missing = visible.find(([k]) => !form[k]?.trim());
      if (missing)
        return fail(
          'Enter ' + missing[1].toLowerCase() + ' before continuing.',
        );
      move(step + 1);
      return;
    }
    wait(true);
    fail('');
    try {
      if (!draft) return receive(await api.publish(state, form));
      if (action === 'back') {
        const fresh = await api.session();
        setState(fresh);
        save(null);
        move(0);
        return;
      }
      const result =
        action === 'check'
          ? await api.payment(state, draft.ref, 'check')
          : await api.checkout(state, draft, (options) =>
              require('react-native-razorpay').default.open(options),
            );
      receive(result);
      if (result.state !== 'published')
        fail(
          'Payment is unconfirmed. If you paid, check the status again in a moment before retrying.',
        );
    } catch (e) {
      if (e.status === 401) {
        setState({ username: null, posting: { ...posting, recent: [] } });
        onAccount(null);
        goTop();
      }
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  if (draft)
    return (
      <>
        <View style={s.panel}>
          <View style={s.mark}>
            <Ionicons name="lock-closed-outline" color={green} size={25} />
          </View>
          <Text style={s.label}>Private draft saved</Text>
          <Text style={s.title}>{draft.title}</Text>
          <Text style={s.note}>{draft.location}</Text>
          <Text style={s.label}>
            {draft.name} · ₹{draft.price} total
          </Text>
          <Text style={s.note}>
            {draft.available
              ? 'Your job goes live automatically after Razorpay confirms payment.'
              : 'Checkout is temporarily closed. Return to Post a local job later to finish.'}
          </Text>
        </View>
        <ErrorText value={error} />
        {draft.available && (
          <Button disabled={busy} press={() => advance('pay')}>
            {busy
              ? 'Please wait…'
              : (draft.test ? 'Test payment · ₹' : 'Pay ₹') +
                draft.price +
                ' with Razorpay'}
          </Button>
        )}
        {draft.available && (
          <Button light disabled={busy} press={() => advance('check')}>
            Check payment status
          </Button>
        )}
        <Button light disabled={busy} press={() => advance('back')}>
          Back to my postings
        </Button>
      </>
    );
  return (
    <>
      {step === 0 && !!posting.recent.length && (
        <View style={s.panel}>
          <Text style={s.label}>My recent postings</Text>
          {posting.recent.map((item) => (
            <Pressable
              key={item.ref}
              style={s.option}
              accessibilityRole="button"
              onPress={() => receive(item)}
            >
              <Text style={s.label}>{item.title} ›</Text>
              <Text style={s.note}>
                {item.location} · {item.name} ·{' '}
                {item.state === 'published' ? 'Published' : 'Resume draft'}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <Text style={s.note}>
        Step {step + 1} of 3 · {state.username}
      </Text>
      <Text style={s.title}>
        {['About the role', 'Requirements', 'Review your listing'][step]}
      </Text>
      {step === 0 && (
        <Text style={s.note}>
          {posting.plans.map((p) => p.name + ' ₹' + p.price).join('   ·   ')}{' '}
          per job.{' '}
          {posting.available
            ? 'Choose at review.'
            : 'You can save a draft while checkout is closed.'}
        </Text>
      )}
      {step === 2 ? (
        <>
          <Values values={form} />
          <Plans
            posting={posting}
            selected={form.plan}
            select={(plan) => change((old) => ({ ...old, plan }))}
          />
        </>
      ) : (
        <View style={s.panel}>
          {visible.map(([key, label, max]) => {
            const props = { title: label, value: form[key] || '' };
            const update = (v) => change((old) => ({ ...old, [key]: v }));
            return max ? (
              <Field
                key={key}
                {...props}
                maxLength={max}
                multiline={max > 100}
                onChangeText={update}
              />
            ) : (
              <Choice
                key={key}
                {...props}
                options={key === 'region' ? state.regions : state.job_types}
                select={update}
              />
            );
          })}
        </View>
      )}
      <ErrorText value={error} />
      <Button disabled={busy} press={() => advance()}>
        {busy
          ? 'Saving…'
          : step === 2
            ? posting.available
              ? 'Continue to payment'
              : 'Save private draft'
            : 'Continue'}
      </Button>
      {step > 0 && (
        <Button light disabled={busy} press={() => move(step - 1)}>
          Back
        </Button>
      )}
    </>
  );
}
function Upload({ cv }) {
  const [file, pick] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [report, show] = useState(null);
  async function choose() {
    try {
      const r = await Picker.getDocumentAsync({
        type: cv
          ? [
              'application/pdf',
              'text/plain',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            ]
          : ['image/*', 'application/pdf'],
        copyToCacheDirectory: true,
      });
      if (r.canceled) return;
      const a = r.assets[0];
      show(null);
      pick(null);
      fail('');
      if (a.size > 4000000) return fail('Choose a file under 4 MB.');
      pick(a);
    } catch {
      fail('Could not read that file. Choose another file.');
    }
  }
  async function analyze() {
    if (!file || busy) return;
    wait(true);
    fail('');
    try {
      show(await api.upload(file, cv));
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <View style={s.panel}>
        <View style={s.mark}>
          <Ionicons name="cloud-upload-outline" size={30} color={green} />
        </View>
        <Text style={s.title}>
          {cv ? 'Check your resume' : 'Extract notice text'}
        </Text>
        <Text style={s.note}>
          {cv
            ? 'Choose a text-based PDF, DOCX or TXT file.'
            : 'Choose an image or PDF.'}{' '}
          Your file is sent to JK Stream when you tap{' '}
          {cv ? 'Analyse' : 'Read notice'}.
        </Text>
        {!!file && <Text style={s.label}>{file.name}</Text>}
        <Button press={choose} light={!!file} disabled={busy}>
          {file ? 'Choose another file' : 'Choose file'}
        </Button>
        {busy && (
          <ActivityIndicator
            color={green}
            accessibilityLabel="Processing document"
          />
        )}
        <ErrorText value={error} />
        {!!file && !report && (
          <Button press={analyze} disabled={busy}>
            {busy
              ? 'Processing…'
              : error
                ? 'Retry'
                : cv
                  ? 'Analyse'
                  : 'Read notice'}
          </Button>
        )}
      </View>
      {report &&
        (cv ? (
          <>
            <View style={s.panel}>
              <Text style={s.title}>{report.category || 'Your results'}</Text>
              <Text style={s.label}>Keyword coverage · {report.score}%</Text>
              <Text style={s.note}>
                Checks for Python, machine learning and data science.
              </Text>
              <Text style={s.body}>
                Skills ·{' '}
                {[...new Set(report.skills)].join(', ') || 'None detected'}
              </Text>
              <Text style={s.body}>
                Experience · {report.experience.join(', ') || 'None detected'}
              </Text>
            </View>
            {report.matches.map((m, i) => (
              <View key={i} style={s.panel}>
                <Text style={s.label}>
                  {m.title} · {m.score}%
                </Text>
                <Text style={s.body}>{m.description}</Text>
              </View>
            ))}
          </>
        ) : (
          <View style={s.panel}>
            <Text selectable style={s.body}>
              {report.text}
            </Text>
          </View>
        ))}
    </>
  );
}

// The reader has no network access. Only validated PDF bytes go into the HTML.
function DocumentView({ url, onError }) {
  const [source, setSource] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    let active = true;
    async function open() {
      const r = await fetch(url, {
        credentials: 'omit',
        signal: controller.signal,
      });
      const limit = 16 * 1024 * 1024;
      if (!r.ok || Number(r.headers.get('content-length')) > limit)
        throw Error();
      const blob = await r.blob();
      if (!blob.size || blob.size > limit) throw Error();
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      if (!/^JVBERi[A-Za-z0-9+/]*={0,2}$/.test(data)) throw Error();
      if (active)
        setSource({
          html: require('./reader.generated').replace('@@DOCUMENT@@', data),
        });
    }
    open()
      .catch(() => {
        if (active) onError();
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [url]);
  if (!source)
    return (
      <View style={s.panel}>
        <ActivityIndicator color={green} />
        <Text style={s.note}>Opening notice…</Text>
      </View>
    );
  return (
    <WebView
      source={source}
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={(req) => req.url === 'about:blank'}
      onError={onError}
      onRenderProcessGone={onError}
      onContentProcessDidTerminate={onError}
      allowFileAccess={false}
      allowUniversalAccessFromFileURLs={false}
      javaScriptCanOpenWindowsAutomatically={false}
    />
  );
}
function Article({ url, close }) {
  const ref = useRef(null),
    [source, setSource] = useState(url),
    [host, setHost] = useState(new URL(url).hostname);
  const [progress, setProgress] = useState(0),
    [failed, fail] = useState(false),
    [version, retry] = useState(0);
  const [canGoBack, setBack] = useState(false);
  const [notice, setNotice] = useState(api.isNotice(url) ? url : null);
  function back() {
    if (notice && notice !== url) {
      setNotice(null);
      setHost(new URL(source).hostname);
      fail(false);
      setBack(false);
      return;
    }
    if (canGoBack && ref.current && !failed) ref.current.goBack();
    else close();
  }
  function navigate(target) {
    if (!api.publicUrl(target)) {
      Alert.alert(
        'Link unavailable',
        'Only secure web pages can be viewed here.',
      );
      return;
    }
    setHost(new URL(target).hostname);
    if (api.isNotice(target)) {
      setNotice(target);
      setProgress(1);
      return;
    }
    setSource(target);
  }
  return (
    <Modal visible onRequestClose={back} animationType="slide">
      <SafeAreaView style={s.full}>
        <View style={s.header}>
          <Pressable accessibilityLabel="Back" hitSlop={10} onPress={back}>
            <Ionicons name="chevron-back" size={25} color={green} />
          </Pressable>
          <Text numberOfLines={1} style={[s.label, { flex: 1 }]}>
            {host}
          </Text>
          <Pressable
            accessibilityLabel="Close page"
            hitSlop={10}
            onPress={close}
          >
            <Ionicons name="close" size={25} color={green} />
          </Pressable>
        </View>
        <View style={{ height: 3, backgroundColor: line }}>
          <View
            style={{
              backgroundColor: green,
              height: 3,
              width: progress < 1 ? progress * 100 + '%' : '0%',
            }}
          />
        </View>
        {failed ? (
          <View style={s.panel}>
            <Text style={s.title}>Couldn’t load this page</Text>
            <Text style={s.note}>
              The publisher may be offline or may restrict access from apps.
            </Text>
            <Button
              press={() => {
                fail(false);
                retry(version + 1);
              }}
            >
              Retry
            </Button>
            <Button light press={close}>
              Back to JK Stream
            </Button>
          </View>
        ) : notice ? (
          <DocumentView
            key={notice + version}
            url={notice}
            onError={() => fail(true)}
          />
        ) : (
          <WebView
            ref={ref}
            key={version}
            source={{ uri: source }}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={(req) => {
              if (api.isNotice(req.url) && req.isTopFrame !== false) {
                navigate(req.url);
                return false;
              }
              return api.publicUrl(req.url) || req.url === 'about:blank';
            }}
            onOpenWindow={(event) => navigate(event.nativeEvent.targetUrl)}
            onLoadProgress={(event) => setProgress(event.nativeEvent.progress)}
            onNavigationStateChange={(nav) => {
              setBack(nav.canGoBack);
              if (api.publicUrl(nav.url)) setHost(new URL(nav.url).hostname);
            }}
            onError={() => fail(true)}
            onRenderProcessGone={() => fail(true)}
            onContentProcessDidTerminate={() => fail(true)}
            thirdPartyCookiesEnabled={false}
            mixedContentMode="never"
            allowFileAccess={false}
            allowUniversalAccessFromFileURLs={false}
            javaScriptCanOpenWindowsAutomatically={false}
            allowsBackForwardNavigationGestures
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}
export function Screen({ route, close, onAccount, onPosted, onDistrict }) {
  if (route.name === 'article')
    return <Article url={route.url} close={close} />;
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.full}>
        <View style={s.header}>
          <Pressable
            hitSlop={12}
            accessibilityLabel="Back to JK Stream"
            onPress={close}
          >
            <Ionicons name="chevron-back" color={green} size={26} />
          </Pressable>
          <Text style={[s.label, { flex: 1 }]}>{names[route.name]}</Text>
          {route.url && (
            <Pressable
              accessibilityLabel="Share listing"
              hitSlop={12}
              onPress={() => Share.share({ message: route.url })}
            >
              <Ionicons name="share-outline" size={22} color={green} />
            </Pressable>
          )}
        </View>
        <Page
          route={route}
          onAccount={onAccount}
          onPosted={onPosted}
          onDistrict={onDistrict}
        />
      </SafeAreaView>
    </Modal>
  );
}
function Page({ route, onAccount, onPosted, onDistrict }) {
  const { name, id } = route,
    scroll = useRef(null);
  const [state, setState] = useState(null),
    [problem, fail] = useState(''),
    [attempt, retry] = useState(0),
    [q, search] = useState('');
  const goTop = () => scroll.current?.scrollTo({ y: 0, animated: false });
  useEffect(() => {
    if (['resume', 'notice'].includes(name)) return;
    let live = true;
    const load = name === 'listing' ? api.listing(id) : api.session();
    load
      .then((result) => {
        if (live) {
          setState(result);
          if (name !== 'listing') onAccount(result.username);
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [attempt, name, id]);
  let body;
  if (['resume', 'notice'].includes(name))
    body = <Upload cv={name === 'resume'} />;
  else if (problem)
    body = (
      <>
        <ErrorText value={problem} />
        <Button
          press={() => {
            fail('');
            retry(attempt + 1);
          }}
        >
          Retry
        </Button>
      </>
    );
  else if (!state) body = <ActivityIndicator color={green} size="large" />;
  else if (name === 'listing') body = <Values values={state} />;
  else if (name === 'district')
    body = (
      <>
        <Field
          title="Location"
          value={q}
          onChangeText={search}
          placeholder="Enter a district, city or state"
        />
        <Button press={() => onDistrict(q.trim())}>
          {q.trim() ? 'Find jobs' : 'All local jobs'}
        </Button>
        <Text style={s.note}>Jammu & Kashmir and Ladakh</Text>
        {state.districts
          .filter((x) => x.toLowerCase().includes(q.toLowerCase()))
          .map((x) => (
            <Button light key={x} press={() => onDistrict(x)}>
              {x}
            </Button>
          ))}
      </>
    );
  else if (name === 'account' || !state.username)
    body = (
      <>
        {name === 'post' && <Plans posting={state.posting} />}
        <Account
          state={state}
          setState={setState}
          onAccount={onAccount}
          posting={name === 'post'}
        />
      </>
    );
  else
    body = (
      <Post
        state={state}
        setState={setState}
        goTop={goTop}
        onAccount={onAccount}
        finished={onPosted}
      />
    );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.page}
      >
        {body}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  full: { flex: 1, backgroundColor: 'white' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderBottomWidth: 1,
    borderColor: line,
  },
  page: {
    padding: 18,
    backgroundColor: '#f5f9f6',
    flexGrow: 1,
    gap: 14,
    paddingBottom: 46,
  },
  panel: {
    backgroundColor: 'white',
    padding: 20,
    gap: 15,
    borderRadius: 20,
    borderColor: line,
    borderWidth: 1,
  },
  title: {
    color: ink,
    fontSize: 24,
    lineHeight: 31,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  note: { color: muted, fontSize: 14, lineHeight: 21 },
  label: { fontWeight: '700', color: ink, fontSize: 15 },
  body: { color: ink, fontSize: 16, lineHeight: 24 },
  mark: {
    backgroundColor: mint,
    alignItems: 'center',
    justifyContent: 'center',
    height: 54,
    width: 54,
    borderRadius: 18,
  },
  button: {
    minHeight: 50,
    padding: 13,
    borderRadius: 14,
    backgroundColor: green,
    justifyContent: 'center',
    alignItems: 'center',
  },
  action: { fontSize: 15, color: '#fff', fontWeight: '700' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#b9cec2',
    backgroundColor: 'white',
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    minHeight: 49,
    fontSize: 16,
    paddingVertical: 12,
    color: ink,
  },
  error: { color: '#ab1c28', fontSize: 14, lineHeight: 21 },
  option: { paddingVertical: 13, borderBottomWidth: 1, borderColor: line },
});
