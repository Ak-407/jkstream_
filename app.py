from flask import Flask, jsonify, render_template, request, redirect, url_for, session
import requests
from bs4 import BeautifulSoup
from urllib.parse import urlparse
import numpy as np
from flask_login import LoginManager, UserMixin, login_user, login_required, logout_user, current_user
from authlib.integrations.flask_client import OAuth
import hashlib
import hmac
import os
import secrets
import tempfile
import shutil
from functools import lru_cache
from pathlib import Path

from werkzeug.security import check_password_hash, generate_password_hash


from flask_sqlalchemy import SQLAlchemy


app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
ROOT = Path(__file__).resolve().parent
database_url = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
if database_url and database_url.startswith(("postgres://", "postgresql://")):
    database_url = "postgresql+psycopg://" + database_url.split("://", 1)[1]
hosted_without_database = bool(os.getenv("VERCEL")) and not database_url
app.config["SQLALCHEMY_DATABASE_URI"] = database_url or (
    "sqlite:///:memory:" if hosted_without_database else "sqlite:///jobs.db"
)
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False


db = SQLAlchemy(app)


# Login Manager
login_manager = LoginManager(app)
login_manager.login_view = "login"



oauth = OAuth(app)

google = oauth.register(
    name='google',
    client_id=os.getenv("GOOGLE_CLIENT_ID"),
    client_secret=os.getenv("GOOGLE_CLIENT_SECRET"),
    access_token_url='https://oauth2.googleapis.com/token',
    authorize_url='https://accounts.google.com/o/oauth2/v2/auth',
    api_base_url='https://www.googleapis.com/oauth2/v2/',
    client_kwargs={'scope': 'openid email profile'},
    redirect_uri=os.getenv("GOOGLE_REDIRECT_URI"),
    jwks_uri='https://www.googleapis.com/oauth2/v3/certs'  # Explicitly set jwks_uri
)

# ----------------------------
# DATABASE MODEL
# ----------------------------
class User(UserMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50))
    email = db.Column(db.String(120), unique=True)
    password = db.Column(db.String(200))  # Normal login
    google_id = db.Column(db.String(200))  # For Google users
    profile_pic = db.Column(db.String(300))

# Routes
@login_manager.user_loader
def load_user(user_id):
    return None if hosted_without_database else db.session.get(User, int(user_id))

# ----------------------------
# REGISTER
# ----------------------------
@app.route('/register', methods=['GET', 'POST'])
def register():
    if request.method == "POST":
        username = request.form["username"]
        email = request.form["email"]
        password = request.form["password"]

        # Hash password
        hashed_password = generate_password_hash(password)

        if User.query.filter_by(email=email).first():
            return "Email already registered!"

        new_user = User(
            username=username,
            email=email,
            password=hashed_password,
            google_id=None
        )

        db.session.add(new_user)
        db.session.commit()

        return redirect(url_for("login"))

    return render_template("register.html")


# ----------------------------
# LOGIN
# ----------------------------
@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == "POST":
        username_or_email = request.form["username"]
        password = request.form["password"]

        # Allow login using either username OR email
        user = User.query.filter(
            (User.username == username_or_email) |
            (User.email == username_or_email)
        ).first()

        if not user:
            return "User not found"

        if not user.password:
            return "Use Google to sign in to this account.", 401
        if len(user.password) == 32 and re.fullmatch(r"[0-9a-f]{32}", user.password):
            if not hmac.compare_digest(hashlib.md5(password.encode()).hexdigest(), user.password):
                return "Incorrect Password", 401
            user.password = generate_password_hash(password)
            db.session.commit()
        elif not check_password_hash(user.password, password):
            return "Incorrect Password", 401

        # LOGIN USER
        login_user(user)
        session["username"] = user.username

        return redirect(url_for("index"))

    return render_template("login.html")


# ----------------------------
# GOOGLE LOGIN
# ----------------------------
@app.route('/google-login')
def google_login():
    if not (os.getenv("GOOGLE_CLIENT_ID") and os.getenv("GOOGLE_CLIENT_SECRET")):
        return "Google sign-in is currently unavailable.", 503
    redirect_uri = os.getenv("GOOGLE_REDIRECT_URI") or url_for("authorize", _external=True)
    return google.authorize_redirect(redirect_uri)


@app.route('/authorize')
def authorize():
    token = google.authorize_access_token()
    user_info = google.get("userinfo").json()

    google_id = user_info.get("id")
    email = user_info.get("email")
    name = user_info.get("name")
    picture = user_info.get("picture")

    user = User.query.filter_by(email=email).first()

    # Create new Google user
    if not user:
        user = User(
            username=name,
            email=email,
            password="",          # No password for Google users
            google_id=google_id,
            profile_pic=picture
        )
        db.session.add(user)
        db.session.commit()

    login_user(user)
    session["username"] = user.username

    return redirect(url_for("index"))


# ----------------------------
# LOGOUT
# ----------------------------
@app.route('/logout')
def logout():
    logout_user()
    session.pop("username", None)
    return redirect(url_for("login"))










class Job(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    job_type = db.Column(db.String(50), nullable=False)
    title = db.Column(db.String(100), nullable=False)
    job_location = db.Column(db.String(100), nullable=False)
    experience = db.Column(db.String(50), nullable=False)
    salary = db.Column(db.String(50), nullable=False)
    eligibility = db.Column(db.String(100), nullable=False)
    functional_area = db.Column(db.String(100), nullable=False)
    detail = db.Column(db.String(100), nullable=False)
    skills = db.Column(db.Text, nullable=False)





@lru_cache(maxsize=1)
def ensure_database_tables():
    db.create_all()


@app.before_request
def prepare_database():
    writes = request.endpoint in {"post_job", "authorize", "google_login"} or (
        request.endpoint in {"login", "register"} and request.method == "POST"
    )
    needs_database = writes or request.endpoint == "index5" or session.get("_user_id")
    if hosted_without_database and writes:
        return "Account changes and job submissions are currently unavailable.", 503
    if needs_database and not hosted_without_database:
        ensure_database_tables()


def gkscrape_news():
    jobnews_list = []

    job_url = "https://jkadworld.com/category/jammu-kashmir-jobs/"
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }

    try:
        job_response = requests.get(job_url, headers=headers)
        if job_response.status_code == 200:
            job_soup = BeautifulSoup(job_response.content, 'html.parser')
            articles = job_soup.find_all("article")

            for article in articles:
                try:
                    title_tag = article.find("h2", class_="cm-entry-title")
                    title = title_tag.get_text(strip=True) if title_tag else "N/A"

                    url_tag = title_tag.find("a") if title_tag else None
                    link = url_tag["href"] if url_tag else "N/A"

                    img_container = article.find("div", class_="cm-featured-image")
                    img_tag = img_container.find("img") if img_container else None
                    image = img_tag["src"] if img_tag else "/static/m.png"

                    description_tag = article.find("div", class_="cm-entry-summary")
                    description = description_tag.get_text(strip=True) if description_tag else "No description available"

                    time_tag = article.find("time", class_="entry-date")
                    jobdate = time_tag.get_text(strip=True) if time_tag else "No date"


                    jobnews_list.append({
                        "gktitle": title,
                        "gklink_url": link,
                        "gkimage_url": image,
                        "gkdescription": description,
                        "time":jobdate,
                    })
                except Exception as e:
                    print(f"Error parsing job post: {e}")
                    continue
    except Exception as e:
        print(f"Error fetching job news: {e}")

    return jobnews_list

@app.route('/api/gknews')
def get_gknews():
    return jsonify(gkscrape_news())







def scrape_news():
    url = 'https://www.bing.com/news/search?q=kashmir&qs=n&form=QBNT&sp=-1&lq=0&pq=kashm&sc=10-5&sk=&cvid=0851B772B9E44B47A08030C01F2F8521&ghsh=0&ghacc=0&ghpl='
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
    response = requests.get(url, headers=headers)

    if response.status_code == 200:
        soup = BeautifulSoup(response.content, 'html.parser')
        articles = soup.find_all('div', class_='news-card')

        news_list = []
        for article in articles[:30]:
            title_tag = article.find('a', class_='title')
            title_text = title_tag.get_text() if title_tag else "No title available"

            image_tag = article.find('img', class_='rms_img')
            image_url = "https:" + image_tag['data-src-hq'] if image_tag and 'data-src-hq' in image_tag.attrs else "/static/m.png"

            link_tag = article.find('a', class_='title')
            link_url = link_tag['href'] if link_tag and 'href' in link_tag.attrs else "#"
            if link_tag and 'href' in link_tag.attrs:
                base_url = link_tag['href'].split("//")[1].split("/")[0]
            else:
                base_url = "#"

            source_tag = article.find('a', class_='biglogo_link')
            source_text = source_tag['title'] if source_tag and 'title' in source_tag.attrs else "No source available"

            description = article.find('div', class_='snippet')
            desc = description.get_text() if description else "No description available"

            news_list.append({
                'title': title_text,
                'image_url': image_url if image_url != "No image available" else image_url,
                'base_url': base_url,
                'link': link_url,
                'desc': desc,
            })

        return news_list
    else:
        return []


def scrape_articles():
    urls = [
        'https://jkalerts.com/category/jammu-kashmir-jobs/govt-jobs-india/'
    ]
    
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
    articles_data = []
    
    for url in urls:
        response = requests.get(url, headers=headers)
        
        if response.status_code == 200:
            soup = BeautifulSoup(response.content, 'html.parser')
            articles = soup.find_all('article', class_='post')
            
            if not articles:
                continue

            for article in articles:
                time_tag = article.find('div', class_='post-date-ribbon')
                time_text = time_tag.get_text() if time_tag else "No date available"

                title_tag = article.find('h2', class_='title')
                title_text = title_tag.get_text() if title_tag else "No title available"

                info_tag = article.find('div', class_='post-info')
                info_text = info_tag.get_text() if info_tag else "No information available"

                image_tag = article.find('img', class_='attachment-ribbon-lite-featured size-ribbon-lite-featured wp-post-image')
                if image_tag:
                    image_url = image_tag.get('src', image_tag.get('/static/m.png', "No image available"))
                else:
                    image_url = '/static/m.png'


                content_tag = article.find('div', class_='post-content')
                content_text = content_tag.get_text() if content_tag else "No content available"

                read_more_tag = article.find('div', class_='readMore').find('a')
                read_more_url = read_more_tag['href'] if read_more_tag and 'href' in read_more_tag.attrs else "#"
                read_more_title = read_more_tag['title'] if read_more_tag and 'title' in read_more_tag.attrs else "Read More"

                articles_data.append({
                    'title': title_text,
                    'image_url': image_url,
                    'info': info_text,
                    'content': content_text,
                    'date': time_text,
                    'link': read_more_url,
                    'read_more_title': read_more_title
                })

        else:
            return {'error': f'Failed to retrieve the articles from {url}'}

    if not articles_data:
        return {'error': 'No articles found from both sources'}

    return articles_data


@app.route('/news-details1')
def news_details1():
    news_link1 = request.args.get('news_link1')
    if not news_link1:
        return 'news1 link is missing', 400

    if not news_link1.startswith(('http://', 'https://')):
        news_link1 = 'https://' + news_link1

    soup = scrape_page(news_link1)
    if soup:
        news_info1 = extract_news_details1(soup,news_link1)
        if news_info1:
            return render_template('index3.html', news_info1=news_info1)
    return f'news1 details not found with url {news_link1}', 404



def extract_news_details1(soup,url):
    try:

        if 'jkalerts.com' in url:
            # For URLs containing jkalerts.com
            news_title1 = soup.select_one('h1.title')
            news_title_text1 = news_title1.text.strip() if news_title1 else "No title available"

            description1 = soup.select_one('p')
            description_text1 = description1.text.strip() if description1 else "No description available"

            content_tag = soup.find('div', class_="tags")
            tags = content_tag.find('a') if content_tag else None
            tag = tags.text.strip() if tags else "No tags available"
            # print("Description:", description_text1)

        else:
            # For URLs containing bing.com/news
            headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
            response = requests.get(url, headers=headers)
            soup = BeautifulSoup(response.content, 'html.parser')
            ar= soup.find_all('article', class_='article-reader-container')
            print(ar)
            news_title1 = soup.select_one('h1.viewsHeaderText')
            news_title_text1 = news_title1.text.strip() if news_title1 else "No title available"
            print(news_title1)

            description1 = soup.select_one('p')
            description_text1 = description1.text.strip() if description1 else "No description available"

            content_tag = soup.find('body', class_="article-body")
            tags = content_tag.find('p') if content_tag else None
            tag = tags.text.strip() if tags else "No tags available"



        return {
            'title': news_title_text1,
            'description': description_text1,
            'tag':tag,
            'url':url
        }
    except Exception as e:
        print(f"Error extracting news details: {str(e)}")































































































def scrape_articles2():
    urls = [
        'https://jkalerts.com/category/jammu-kashmir-jobs/',
        'https://jkalerts.com/category/jammu-kashmir-news/kashmir-news/'
    ]

    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    articles_data2 = []

    for url in urls:
        response = requests.get(url, headers=headers)

        if response.status_code == 200:
            soup = BeautifulSoup(response.content, 'html.parser')
            articles = soup.find_all('article', class_='post')

            for article in articles:
                time_tag = article.find('div', class_='post-date-ribbon')
                time_text = time_tag.get_text() if time_tag else "No date available"

                title_tag = article.find('h2', class_='title')
                title_text = title_tag.get_text() if title_tag else "No title available"

                info_tag = article.find('div', class_='post-info')
                info_text = info_tag.get_text() if info_tag else "No information available"

                image_tag = article.find('img', class_='attachment-ribbon-lite-featured size-ribbon-lite-featured wp-post-image')
                image_url = image_tag['src'] if image_tag and 'src' in image_tag.attrs else "No image available"

                content_tag = article.find('div', class_='post-content')
                content_text = content_tag.get_text() if content_tag else "No content available"

                read_more_tag = article.find('div', class_='readMore')
                a_tag = read_more_tag.find('a') if read_more_tag else None
                read_more_url = a_tag['href'] if a_tag and 'href' in a_tag.attrs else "#"
                read_more_title = a_tag['title'] if a_tag and 'title' in a_tag.attrs else "Read More"

                articles_data2.append({
                    'title': title_text,
                    'image_url': image_url,
                    'info': info_text,
                    'content': content_text,
                    'date': time_text,
                    'read_more_url': read_more_url,
                    'read_more_title': read_more_title
                })
        else:
            print(f'Failed to retrieve articles from {url} — Status code: {response.status_code}')

    if not articles_data2:
        return {'error': 'No articles found from any URL'}

    return articles_data2

@app.route('/news-details')
def news_details():
    news_link = request.args.get('news_link')
    if not news_link:
        return 'news link is missing', 400

    if not news_link.startswith(('http://', 'https://')):
        news_link = 'https://' + news_link

    soup = scrape_page(news_link)
    if soup:
        news_info = extract_news_details(soup, news_link)
        if news_info:
            return render_template('index4.html', news_info=news_info)

    return f'news details not found with url {news_link}', 404

def scrape_page(url):
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    try:
        response = requests.get(url, headers=headers)
        if response.status_code == 200:
            return BeautifulSoup(response.content, 'html.parser')
    except Exception as e:
        print(f"Error fetching {url}: {e}")
    return None

def extract_news_details(soup, url):
    try:
        news_title = soup.select_one('h1.title')
        news_title_text = news_title.text.strip() if news_title else "No title available"

        description = soup.select_one('p')
        description_text = description.text.strip() if description else "No description available"

        content_tag = soup.find('div', class_="tags")
        tags = content_tag.find('a') if content_tag else None
        tag = tags.text.strip() if tags else "No tags available"

        print("Description:", description_text)

        return {
            'title': news_title_text,
            'description': description_text,
            'tag': tag,
            'url': url
        }
    except Exception as e:
        print(f"Error extracting news details: {str(e)}")
        return None














































def scrape_job_postings():
    url = 'https://linkingsky.com/government-exams/government-jobs-in-jammu-and-kashmir.html'
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    response = requests.get(url, headers=headers)

    if response.status_code == 200:
        soup = BeautifulSoup(response.content, 'html.parser')

        # Find the table
        tables = soup.find_all('table', class_='tbl_states_jobs')

        job_list = []

        for table in tables:
            rows = table.find_all('tr')

            for row in rows[1:]:  # skip header row
                tds = row.find_all('td')
                if len(tds) < 6:
                    continue

                # Extract values by index
                post_date = tds[0].get_text(strip=True)

                org_td = tds[1]
                organization_name = org_td.get_text(strip=True)
                organization_link_tag = org_td.find('a')
                organization_link = organization_link_tag['href'] if organization_link_tag else "No link available"

                # Parse only base URL
                if organization_link != "No link available":
                    parsed = urlparse(organization_link)
                    base_url = parsed.scheme + "://" + parsed.netloc
                else:
                    base_url = organization_link

                posts = tds[2].get_text(strip=True)
                qualification = tds[3].get_text(strip=True)
                last_date = tds[5].get_text(strip=True)

                job_list.append({
                    'post_date': post_date,
                    'organization': organization_name,
                    'posts': posts,
                    'qualification': qualification,
                    'last_date': last_date,
                    'link': base_url
                })

        return job_list

    else:
        return []



def scrape_articles4():
    urls = [
        'https://jkalerts.com/category/jammu-kashmir-notifications/'
    ]
    
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
    articles_data = []
    
    for url in urls:
        response = requests.get(url, headers=headers)
        
        if response.status_code == 200:
            soup = BeautifulSoup(response.content, 'html.parser')
            articles = soup.find_all('article', class_='post')
            
            if not articles:
                continue

            for article in articles:

                title_tag = article.find('h2', class_='title')
                title_text = title_tag.get_text() if title_tag else "No title available"

                articles_data.append({
                    'title': title_text,
                })

        else:
            return {'error': f'Failed to retrieve the articles from {url}'}

    if not articles_data:
        return {'error': 'No articles found from both sources'}

    return articles_data

def scrape_articles44():
    urls = [
        'https://jkalerts.com/category/jammu-kashmir-notifications/'
    ]
    
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
    articles_data = []
    
    for url in urls:
        response = requests.get(url, headers=headers)
        
        if response.status_code == 200:
            soup = BeautifulSoup(response.content, 'html.parser')
            articles = soup.find_all('article', class_='post')
            
            if not articles:
                continue

            for article in articles:

                title_tag = article.find('h2', class_='title')
                title_text = title_tag.get_text() if title_tag else "No title available"

                articles_data.append({
                    'title': title_text,
                })

        else:
            return {'error': f'Failed to retrieve the articles from {url}'}

    if not articles_data:
        return {'error': 'No articles found from both sources'}

    return articles_data

def scrape_articles5():
    urls = [
        'https://jkalerts.com/category/jammu-kashmir-jobs/jk-jobs-updates/'
    ]
    
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
    articles_data = []
    
    for url in urls:
        response = requests.get(url, headers=headers)
        
        if response.status_code == 200:
            soup = BeautifulSoup(response.content, 'html.parser')
            articles = soup.find_all('article', class_='post')
            
            if not articles:
                continue

            for article in articles:

                title_tag = article.find('h2', class_='title')
                title_text = title_tag.get_text() if title_tag else "No title available"

                articles_data.append({
                    'title': title_text,
                })

        else:
            return {'error': f'Failed to retrieve the articles from {url}'}

    if not articles_data:
        return {'error': 'No articles found from both sources'}

    return articles_data




def scrape_page(url):
    try:
        response = requests.get(url)
        response.raise_for_status()  # Raise an HTTPError for bad responses
        soup = BeautifulSoup(response.text, 'html.parser')
        return soup
    except requests.exceptions.RequestException as e:
        print(f"Error during requests to {url}: {str(e)}")
        return None














@app.route('/scrape')
def scrape():
    page_number = int(request.args.get('page', 1))
    query = request.args.get('q', '')
    base_url = "https://www.google.com/about/careers/applications/jobs/results"
    url = f"{base_url}?start={166 * (page_number - 1)}"

    if query:
        url += f"&q={query}"

    soup = scrape_page(url)
    if soup:
        job_elements = soup.select('div.sMn82b')
        jobs = []
        for job in job_elements[:3]:
            try:
                title_element = job.select_one('h3.QJPWVe')
                title = title_element.text if title_element else "No title found"
                
                place_elements = job.select('span.r0wTof')
                places = [element.text for element in place_elements if element.text]
                place = ", ".join(places) if places else "No location found"
                
                qualifications_element = job.select_one('div.Xsxa1e')
                qualifications_list = qualifications_element.select('ul li') if qualifications_element else []
                qualifications = [li.text for li in qualifications_list if li.text]
                
                # Extract the job link
                link_element = job.select_one('a[jsname="hSRGPd"]')
                job_link = link_element['href'] if link_element else "#"
                
                # Ensure the URL is absolute
                if job_link.startswith('/'):
                    job_link = f"https://www.google.com{job_link}"
                
                job_info = {
                    'title': title,
                    'place': place,
                    'qualifications': qualifications,
                    'link': job_link
                }
                jobs.append(job_info)
            except Exception as e:
                print(f"Error processing job element: {str(e)}")
                continue
        return jsonify(jobs)
    return jsonify({'error': 'Failed to retrieve data'}), 500

@app.route('/job-details')
def job_details():
    job_link = request.args.get('job_link')
    if not job_link:
        return 'Job link is missing', 400

    if not job_link.startswith(('http://', 'https://')):
        job_link = 'https://www.google.com/about/careers/applications/' + job_link

    soup = scrape_page(job_link)
    if soup:
        job_info = extract_job_details(soup)
        if job_info:
            return render_template('index2.html', job_info=job_info)
    return f'Job details not found with url {job_link}', 404



def extract_job_details(soup):
    try:
        job_title = soup.select_one('h2.p1N2lc').text.strip()  # Update with correct selector
        location = soup.select_one('span.r0wTof').text.strip()  # Update with correct selector
        qualifications = [li.text.strip() for li in soup.select('div.KwJkGe')]  # Update with correct selector
        description = soup.select_one('div.aG5W3 > p').text.strip()  # Update with correct selector

        # Extract the Apply button URL
        apply_button = soup.select_one('a#apply-action-button')
        apply_url = apply_button['href'] if apply_button and 'href' in apply_button.attrs else None
        
        return {
            'title': job_title,
            'location': location,
            'qualifications': qualifications,
            'description': description,
            'apply_url': 'https://www.google.com/about/careers/applications/'+apply_url  # Add the Apply URL to the result
        }
    except AttributeError as e:
        print(f"Error extracting job details: {str(e)}")
        return None


@app.route('/')
def index():
    username = session.get('username')
    return render_template('index.html', username=username)

@app.route('/improveresume')
def index3449():
    return render_template('improveresume.html')


@app.route('/index2.html')
def index2():
    return render_template('index2.html')

@app.route('/index4.html')
def index3():
    return render_template('index4.html')

@app.route('/index3.html')
def index4():
    return render_template('index3.html')

@app.route('/job-posting')
def index5():
    jobs = [] if hosted_without_database else Job.query.all()
    return render_template('job-posting.html', jobs=jobs)



@app.route('/jobform')
def index6():
    return render_template('jobform.html')



@app.route('/postjob', methods=['POST'])
def post_job():
    job_type = request.form['job_type']
    title = request.form['title']
    job_location = request.form['job_location']
    experience = request.form['experience']
    salary = request.form['salary']
    eligibility = request.form['eligibility']
    functional_area = request.form['functional_area']
    detail = request.form['detail']
    skills = request.form['skills']

    new_job = Job(
        job_type=job_type,
        title=title,
        job_location=job_location,
        experience=experience,
        salary=salary,
        eligibility=eligibility,
        functional_area=functional_area,
        detail=detail,
        skills=skills
    )

    db.session.add(new_job)
    db.session.commit()

    return redirect(url_for('index'))


@app.route('/api/news')
def get_articles():
    articles = scrape_articles()
    news = scrape_news()
    combined_data = articles + news
    return jsonify(combined_data)

@app.route('/api/gknews')
def gkget_articles():
    gknews = gkscrape_news()
    return jsonify(gknews)


@app.route('/api/news2')
def get_articles2():
    news2 = scrape_articles2()
    return jsonify(news2)

@app.route('/api/news3')
def get_articles3():
    news3 = scrape_job_postings()
    return jsonify(news3)

@app.route('/api/news4')
def get_articles4():
    news4 = scrape_articles4()
    return jsonify(news4)
@app.route('/api/news44')
def get_articles44():
    news4 = scrape_articles44()
    return jsonify(news4)


@app.route('/api/news5')
def get_articles5():
    news5 = scrape_articles5()
    return jsonify(news5)


# if __name__ == '__main__':
#     app.run(debug=True)









from flask import Flask, render_template, request, redirect, url_for


# Questions for web development
webdev_questions = [
    {"id": 1, "question": "What does HTML stand for?", "options": ["HyperText Markup Language", "Hyperlinks and Text Markup Language", "Home Tool Markup Language", "Hyper Tool Markup Language"], "answer": "HyperText Markup Language"},
    {"id": 2, "question": "What does CSS stand for?", "options": ["Cascading Style Sheets", "Colorful Style Sheets", "Creative Style Sheets", "Computer Style Sheets"], "answer": "Cascading Style Sheets"},
    {"id": 3, "question": "What is the purpose of JavaScript?", "options": ["Styling web pages", "Structuring content", "Adding interactivity", "Connecting to a database"], "answer": "Adding interactivity"},
    # {"id": 4, "question": "Which HTML tag is used to define an unordered list?", "options": ["<ul>", "<ol>", "<li>", "<list>"], "answer": "<ul>"},
    # {"id": 5, "question": "Which property is used to change the background color in CSS?", "options": ["color", "background-color", "bg-color", "background"], "answer": "background-color"},
    # {"id": 6, "question": "What is the default positioning of elements in CSS?", "options": ["Relative", "Static", "Absolute", "Fixed"], "answer": "Static"},
    # {"id": 7, "question": "Which HTML attribute is used to specify an image source?", "options": ["src", "href", "alt", "link"], "answer": "src"},
    # {"id": 8, "question": "What does the DOM stand for?", "options": ["Document Object Model", "Data Object Module", "Dynamic Object Model", "Document Oriented Model"], "answer": "Document Object Model"},
    # {"id": 9, "question": "Which tag is used for creating a hyperlink in HTML?", "options": ["<a>", "<link>", "<href>", "<url>"], "answer": "<a>"},
    # {"id": 10, "question": "What does the 'float' property do in CSS?", "options": ["Positions elements relative to the viewport", "Allows elements to be aligned left or right", "Fixes an element on the page", "Changes element size"], "answer": "Allows elements to be aligned left or right"},
    # {"id": 11, "question": "What is the correct syntax to link an external CSS file?", "options": ["<style src='style.css'>", "<link rel='stylesheet' href='style.css'>", "<css href='style.css'>", "<stylesheet='style.css'>"], "answer": "<link rel='stylesheet' href='style.css'>"},
    # {"id": 12, "question": "Which tag is used to define a table header in HTML?", "options": ["<th>", "<tr>", "<td>", "<thead>"], "answer": "<th>"},
    # {"id": 13, "question": "What is the difference between 'id' and 'class' in HTML?", "options": ["id is used for styling and class is for JavaScript", "id is unique, class can be reused", "id is global, class is local", "There is no difference"], "answer": "id is unique, class can be reused"},
    # {"id": 14, "question": "What is the box model in CSS?", "options": ["A method to position elements", "A layout concept including margins, borders, padding, and content", "A type of grid layout", "A responsive design principle"], "answer": "A layout concept including margins, borders, padding, and content"},
    # {"id": 15, "question": "What is the purpose of the <meta> tag?", "options": ["Define content structure", "Include metadata like description and keywords", "Link external CSS", "Specify viewport settings"], "answer": "Include metadata like description and keywords"},
    # {"id": 16, "question": "Which HTML5 element is used for video playback?", "options": ["<media>", "<video>", "<embed>", "<iframe>"], "answer": "<video>"},
    # {"id": 17, "question": "What is the difference between 'inline' and 'block' elements?", "options": ["Block elements are styled, inline elements are not", "Inline elements do not start on a new line, block elements do", "Block elements are smaller", "Inline elements cannot have children"], "answer": "Inline elements do not start on a new line, block elements do"},
    # {"id": 18, "question": "What does HTTP stand for?", "options": ["HyperText Transfer Protocol", "Hyperlink Text Transfer Protocol", "HyperText Transmission Protocol", "Hyper Tool Transfer Protocol"], "answer": "HyperText Transfer Protocol"},
    # {"id": 19, "question": "Which JavaScript method is used to select an element by ID?", "options": ["getElementById", "getElementsByClassName", "querySelector", "getById"], "answer": "getElementById"},
    # {"id": 20, "question": "Which CSS property is used to make text bold?", "options": ["font-weight", "font-style", "text-decoration", "text-transform"], "answer": "font-weight"}
]


# Questions for machine learning
ml_questions = [
    {"id": 1, "question": "What is supervised learning?", "options": ["Learning without labels", "Learning with labeled data", "Learning with reinforcement", "Unsupervised clustering"], "answer": "Learning with labeled data"},
    {"id": 2, "question": "Which algorithm is used for classification?", "options": ["Linear Regression", "Logistic Regression", "K-Means Clustering", "PCA"], "answer": "Logistic Regression"},
    {"id": 3, "question": "What is overfitting in machine learning?", "options": ["Model performs well on new data", "Model fits training data too well", "Model performs poorly on all data", "Model uses unsupervised learning"], "answer": "Model fits training data too well"},
    {"id": 4, "question": "What does a confusion matrix represent?", "options": ["Accuracy of the model", "True/False positive and negative counts", "Clustering results", "Data normalization"], "answer": "True/False positive and negative counts"},
    {"id": 5, "question": "Which activation function is commonly used in neural networks?", "options": ["Sigmoid", "Relu", "Tanh", "All of the above"], "answer": "All of the above"},
    {"id": 6, "question": "What is the purpose of gradient descent?", "options": ["To find the maximum of a function", "To minimize the cost function", "To normalize data", "To generate features"], "answer": "To minimize the cost function"},
    {"id": 7, "question": "Which library is used for deep learning in Python?", "options": ["NumPy", "Pandas", "Keras", "Matplotlib"], "answer": "Keras"},
    {"id": 8, "question": "What is the curse of dimensionality?", "options": ["Too many features making the model complex", "Insufficient data", "Overfitting due to noise", "Incorrect model choice"], "answer": "Too many features making the model complex"},
    {"id": 9, "question": "What is the purpose of feature scaling?", "options": ["To improve model training speed", "To reduce features", "To increase dataset size", "To remove outliers"], "answer": "To improve model training speed"},
    {"id": 10, "question": "What is the role of a loss function?", "options": ["To calculate model accuracy", "To optimize data preprocessing", "To measure prediction error", "To split the dataset"], "answer": "To measure prediction error"},
    {"id": 11, "question": "What is PCA used for?", "options": ["Classification", "Clustering", "Dimensionality Reduction", "Data Normalization"], "answer": "Dimensionality Reduction"},
    {"id": 12, "question": "What is the output of the softmax function?", "options": ["Binary classification", "Cluster centroids", "Probabilities summing to 1", "Reduced dimensions"], "answer": "Probabilities summing to 1"},
    {"id": 13, "question": "Which metric is used to evaluate a regression model?", "options": ["Accuracy", "Precision", "R-squared", "F1 Score"], "answer": "R-squared"},
    {"id": 14, "question": "What is a hyperparameter in machine learning?", "options": ["A parameter of the model", "A parameter set before training", "A result of the model", "A type of dataset"], "answer": "A parameter set before training"},
    {"id": 15, "question": "What is reinforcement learning?", "options": ["Learning with labeled data", "Learning without any feedback", "Learning by reward and punishment", "Learning with supervised labels"], "answer": "Learning by reward and punishment"},
    {"id": 16, "question": "What is K in K-Nearest Neighbors?", "options": ["Number of neighbors to consider", "Number of classes", "Distance metric", "Number of clusters"], "answer": "Number of neighbors to consider"},
    {"id": 17, "question": "Which technique is used to prevent overfitting?", "options": ["Batch normalization", "Dropout", "L2 regularization", "All of the above"], "answer": "All of the above"},
    {"id": 18, "question": "What is an epoch in training a neural network?", "options": ["A batch of data", "One complete pass through the dataset", "A single data point", "A training error"], "answer": "One complete pass through the dataset"},
    {"id": 19, "question": "What is cross-validation?", "options": ["Testing model on new data", "Dividing data into training and validation sets", "A technique to split and test multiple times", "Hyperparameter tuning"], "answer": "A technique to split and test multiple times"},
    {"id": 20, "question": "What is a decision tree?", "options": ["A clustering algorithm", "A supervised learning model", "An unsupervised learning model", "A normalization method"], "answer": "A supervised learning model"}
]

jkssb_questions = [
    {"id": 1, "question": "What is the full form of JKSSB?", "options": ["Jammu and Kashmir State Services Board", "Jammu and Kashmir Services Selection Board", "Jammu and Kashmir Selection Service Bureau", "Jammu and Kashmir Staff Selection Board"], "answer": "Jammu and Kashmir Services Selection Board"},
    {"id": 2, "question": "In which year was the JKSSB established?", "options": ["1952", "1985", "1990", "1995"], "answer": "1995"},
    {"id": 3, "question": "Who is the current chairman of JKSSB?", "options": ["Dr. Manohar Lal", "Dr. Saurabh Bhagat", "Shri R.K. Verma", "Shri Abdul Majid Bhat"], "answer": "Dr. Saurabh Bhagat"},
    {"id": 4, "question": "What is the main function of the JKSSB?", "options": ["Conducting exams for government jobs", "Recruiting private sector staff", "Providing consultancy to government departments", "Managing government projects"], "answer": "Conducting exams for government jobs"},
    {"id": 5, "question": "Which of the following is NOT a part of JKSSB’s recruitment process?", "options": ["Written exam", "Interview", "Physical test", "Walk-in interviews"], "answer": "Walk-in interviews"},
    {"id": 6, "question": "The JKSSB headquarters is located in which city?", "options": ["Srinagar", "Jammu", "Kashmir", "Poonch"], "answer": "Jammu"},
    {"id": 7, "question": "What is the minimum age required to apply for most posts under JKSSB?", "options": ["18 years", "21 years", "25 years", "30 years"], "answer": "18 years"},
    {"id": 8, "question": "What is the maximum age limit for applying for JKSSB exams?", "options": ["35 years", "40 years", "45 years", "50 years"], "answer": "40 years"},
    {"id": 9, "question": "Which type of posts are primarily filled by JKSSB?", "options": ["Government administrative posts", "Public sector jobs", "Private sector jobs", "Teaching jobs"], "answer": "Government administrative posts"},
    {"id": 10, "question": "What is the application fee for JKSSB exams?", "options": ["Rs. 500", "Rs. 300", "Rs. 100", "Rs. 200"], "answer": "Rs. 300"},
    {"id": 11, "question": "Which of the following posts does JKSSB recruit for?", "options": ["Junior Assistant", "Assistant Registrar", "Junior Engineer", "All of the above"], "answer": "All of the above"},
    {"id": 12, "question": "The JKSSB exam for junior assistants is conducted at what level?", "options": ["State level", "District level", "National level", "Block level"], "answer": "State level"},
    {"id": 13, "question": "What is the selection process for the JKSSB posts?", "options": ["Written exam, followed by interview", "Written exam only", "Interview only", "Group discussion"], "answer": "Written exam, followed by interview"},
    {"id": 14, "question": "What type of questions are asked in the JKSSB written exam?", "options": ["Multiple choice questions", "Descriptive questions", "Practical exams", "Essay writing"], "answer": "Multiple choice questions"},
    {"id": 15, "question": "Which subject is commonly included in JKSSB exams for various posts?", "options": ["General Knowledge", "Mathematics", "Science", "All of the above"], "answer": "General Knowledge"},
    {"id": 16, "question": "What is the educational qualification required for most JKSSB posts?", "options": ["10th pass", "12th pass", "Graduation", "Post-graduation"], "answer": "Graduation"},
    {"id": 17, "question": "What is the format of the JKSSB exam?", "options": ["Objective type questions", "Subjective type questions", "Practical tests", "Mixed format"], "answer": "Objective type questions"},
    {"id": 18, "question": "The JKSSB recruitment process includes which of the following?", "options": ["Written exam", "Skill test", "Document verification", "All of the above"], "answer": "All of the above"},
    {"id": 19, "question": "Which of the following is a required document for JKSSB exam application?", "options": ["Aadhaar card", "PAN card", "Passport", "Voter ID"], "answer": "Aadhaar card"},
    {"id": 20, "question": "What is the official website of the JKSSB?", "options": ["www.jkssb.nic.in", "www.jk.gov.in", "www.ssbjk.org", "www.jkssbrecruitment.com"], "answer": "www.jkssb.nic.in"}
]
mbbs_questions = [
    {"id": 1, "question": "What is the full form of MBBS?", "options": ["Master of Business and Bachelor of Surgery", "Medical Bachelor and Bachelor of Surgery", "Medico Bachelor and Surgeon", "Medicine and Surgery Bachelor of Science"], "answer": "Medical Bachelor and Bachelor of Surgery"},
    {"id": 2, "question": "Which of the following is the largest organ in the human body?", "options": ["Heart", "Lungs", "Skin", "Liver"], "answer": "Skin"},
    {"id": 3, "question": "Which part of the brain controls breathing?", "options": ["Cerebellum", "Medulla Oblongata", "Cerebrum", "Thalamus"], "answer": "Medulla Oblongata"},
    {"id": 4, "question": "Which vitamin is produced by the skin when exposed to sunlight?", "options": ["Vitamin A", "Vitamin C", "Vitamin D", "Vitamin E"], "answer": "Vitamin D"},
    {"id": 5, "question": "What is the normal range of human body temperature?", "options": ["35°C - 36°C", "36°C - 37°C", "37°C - 38°C", "38°C - 39°C"], "answer": "36°C - 37°C"},
    {"id": 6, "question": "Which of the following is NOT a type of blood cell?", "options": ["Erythrocyte", "Leukocyte", "Thrombocyte", "Nephrocyte"], "answer": "Nephrocyte"},
    {"id": 7, "question": "Which hormone is responsible for regulating the blood sugar level?", "options": ["Insulin", "Adrenaline", "Thyroxine", "Cortisol"], "answer": "Insulin"},
    {"id": 8, "question": "What is the main function of red blood cells?", "options": ["Transport oxygen", "Fight infections", "Clot blood", "Regulate body temperature"], "answer": "Transport oxygen"},
    {"id": 9, "question": "Which of the following organs is responsible for filtering blood in the human body?", "options": ["Heart", "Kidney", "Lungs", "Liver"], "answer": "Kidney"},
    {"id": 10, "question": "What is the basic structural unit of the human body?", "options": ["Cell", "Tissue", "Organ", "System"], "answer": "Cell"},
    {"id": 11, "question": "Which type of muscle is responsible for voluntary movements?", "options": ["Smooth muscle", "Cardiac muscle", "Skeletal muscle", "None of the above"], "answer": "Skeletal muscle"},
    {"id": 12, "question": "What is the function of the lymphatic system?", "options": ["Transport oxygen", "Digest food", "Fight infections", "Regulate temperature"], "answer": "Fight infections"},
    {"id": 13, "question": "Which part of the human body is responsible for producing insulin?", "options": ["Pancreas", "Liver", "Kidneys", "Lungs"], "answer": "Pancreas"},
    {"id": 14, "question": "Which of the following is a primary function of the kidneys?", "options": ["Digestion of food", "Excretion of waste products", "Production of red blood cells", "Regulation of body temperature"], "answer": "Excretion of waste products"},
    {"id": 15, "question": "Which type of joint is found in the human shoulder?", "options": ["Ball and socket joint", "Hinge joint", "Pivot joint", "Gliding joint"], "answer": "Ball and socket joint"},
    {"id": 16, "question": "What is the medical term for high blood pressure?", "options": ["Hypertension", "Hypotension", "Arrhythmia", "Anemia"], "answer": "Hypertension"},
    {"id": 17, "question": "Which of the following is a common treatment for bacterial infections?", "options": ["Antibiotics", "Antivirals", "Painkillers", "Vaccines"], "answer": "Antibiotics"},
    {"id": 18, "question": "What is the function of platelets in the blood?", "options": ["Transport oxygen", "Fight infections", "Clot blood", "Regulate body temperature"], "answer": "Clot blood"},
    {"id": 19, "question": "Which organ is responsible for the production of bile?", "options": ["Liver", "Stomach", "Pancreas", "Spleen"], "answer": "Liver"},
    {"id": 20, "question": "Which of the following is a common symptom of diabetes?", "options": ["Excessive thirst", "Blurred vision", "Frequent urination", "All of the above"], "answer": "All of the above"}
]
jkpsi_questions = [
    {"id": 1, "question": "What is the full form of JKPSI?", "options": ["Jammu & Kashmir Police Sub-Inspector", "Jammu & Kashmir Public Service Inspector", "Jammu & Kashmir Police Senior Inspector", "Jammu & Kashmir Police Service Inspector"], "answer": "Jammu & Kashmir Police Sub-Inspector"},
    {"id": 2, "question": "Who is the current Director General of Police (DGP) in Jammu and Kashmir?", "options": ["Dilbag Singh", "Sanjay Sahay", "Vijay Kumar", "Ashok Kumar"], "answer": "Dilbag Singh"},
    {"id": 3, "question": "Which of the following is the first rank in the Jammu and Kashmir Police Service?", "options": ["Constable", "Sub-Inspector", "Inspector", "Assistant Sub-Inspector"], "answer": "Constable"},
    {"id": 4, "question": "In which year did Jammu and Kashmir Police come into existence?", "options": ["1947", "1951", "1963", "1965"], "answer": "1963"},
    {"id": 5, "question": "What is the primary role of a Sub-Inspector in JK Police?", "options": ["Traffic management", "Investigation of crimes", "Public relations", "Law enforcement at the district level"], "answer": "Investigation of crimes"},
    {"id": 6, "question": "Which of the following is the largest district in Jammu and Kashmir by area?", "options": ["Jammu", "Srinagar", "Anantnag", "Kupwara"], "answer": "Jammu"},
    {"id": 7, "question": "What is the main law enforcement agency in Jammu and Kashmir?", "options": ["Jammu & Kashmir Police", "Central Reserve Police Force", "Border Security Force", "Jammu & Kashmir Armed Police"], "answer": "Jammu & Kashmir Police"},
    {"id": 8, "question": "Which is the highest rank in Jammu and Kashmir Police?", "options": ["Director General of Police", "Inspector General of Police", "Deputy Inspector General", "Superintendent of Police"], "answer": "Director General of Police"},
    {"id": 9, "question": "What does the term 'Police Station' refer to in JKPSI exams?", "options": ["A central police unit", "A legal term for arresting criminals", "A location for police officers to perform duties", "A place for police training"], "answer": "A location for police officers to perform duties"},
    {"id": 10, "question": "Which department is responsible for the investigation of economic crimes in Jammu and Kashmir?", "options": ["Crime Branch", "Special Operations Group", "Intelligence Department", "CID"], "answer": "Crime Branch"},
    {"id": 11, "question": "What is the procedure for filing an FIR in Jammu and Kashmir?", "options": ["By the police only", "By any citizen at the police station", "Only by a senior officer", "Only by a lawyer"], "answer": "By any citizen at the police station"},
    {"id": 12, "question": "What is the key function of the Jammu and Kashmir Police Academy?", "options": ["To train police officers", "To conduct criminal investigations", "To draft police regulations", "To maintain police records"], "answer": "To train police officers"},
    {"id": 13, "question": "What is the JKPSI exam syllabus primarily focused on?", "options": ["General knowledge, reasoning, and law", "Technology and communication", "Business and economics", "Health and safety"], "answer": "General knowledge, reasoning, and law"},
    {"id": 14, "question": "Which section of the Indian Penal Code deals with punishment for theft?", "options": ["Section 378", "Section 379", "Section 380", "Section 381"], "answer": "Section 379"},
    {"id": 15, "question": "What is the maximum age limit for a candidate to apply for the JKPSI exam?", "options": ["28 years", "30 years", "32 years", "35 years"], "answer": "28 years"},
    {"id": 16, "question": "In which year was the Jammu and Kashmir Police Act passed?", "options": ["1961", "1963", "1982", "1990"], "answer": "1982"},
    {"id": 17, "question": "Which of the following is considered a critical skill for a Sub-Inspector in Jammu and Kashmir?", "options": ["Leadership", "Computer knowledge", "First aid", "Public speaking"], "answer": "Leadership"},
    {"id": 18, "question": "Which of the following ranks comes directly below Sub-Inspector in Jammu and Kashmir Police?", "options": ["Assistant Sub-Inspector", "Head Constable", "Constable", "Inspector"], "answer": "Assistant Sub-Inspector"},
    {"id": 19, "question": "What is the minimum educational qualification required to apply for the JKPSI exam?", "options": ["10th pass", "12th pass", "Graduation", "Post-graduation"], "answer": "Graduation"},
    {"id": 20, "question": "What does the term 'Intelligence' refer to in the context of JKPSI?", "options": ["Criminal investigation methods", "Gathering and analyzing information related to security threats", "Detecting fraud in elections", "Public awareness campaigns"], "answer": "Gathering and analyzing information related to security threats"}
]
cusr_entrance_questions = [
    {"id": 1, "question": "What is the full form of CUSR?", "options": ["Central University of Srinagar", "College of University of Srinagar", "Centralized University of Srinagar", "Centre for University Studies, Srinagar"], "answer": "Central University of Srinagar"},
    {"id": 2, "question": "Which of the following is a primary objective of CUSR?", "options": ["To provide quality education", "To promote cultural diversity", "To increase job opportunities", "To engage in research and development"], "answer": "To provide quality education"},
    {"id": 3, "question": "In which year was the Central University of Srinagar established?", "options": ["2005", "2008", "2011", "2014"], "answer": "2009"},
    {"id": 4, "question": "What is the official website of Central University of Srinagar?", "options": ["www.cusr.ac.in", "www.cusrinagar.edu", "www.srinagaruni.edu", "www.centraluniv.edu"], "answer": "www.cusr.ac.in"},
    {"id": 5, "question": "Which of the following is a common admission test for CUSR?", "options": ["CUCET", "JEE", "NEET", "CAT"], "answer": "CUCET"},
    {"id": 6, "question": "CUSR offers which type of courses?", "options": ["Undergraduate", "Postgraduate", "Doctoral", "All of the above"], "answer": "All of the above"},
    {"id": 7, "question": "Which of the following is one of the key programs offered at CUSR?", "options": ["MBA", "M.Tech", "MA in English", "BBA"], "answer": "MA in English"},
    {"id": 8, "question": "Which stream is commonly associated with the Central University of Srinagar?", "options": ["Science", "Humanities", "Engineering", "Medical"], "answer": "Humanities"},
    {"id": 9, "question": "What is the selection process for the CUSR entrance exam?", "options": ["Written test followed by an interview", "Online exam only", "Group discussion", "Direct admission based on merit"], "answer": "Written test followed by an interview"},
    {"id": 10, "question": "What is the minimum eligibility criteria for undergraduate courses at CUSR?", "options": ["12th pass with relevant stream", "Graduation with relevant stream", "10th pass", "Diploma in the respective subject"], "answer": "12th pass with relevant stream"},
    {"id": 11, "question": "Which entrance exam score is considered for admission to postgraduate courses in CUSR?", "options": ["CUCET", "CAT", "GATE", "JEE Main"], "answer": "CUCET"},
    {"id": 12, "question": "How long is the MA program in English at CUSR?", "options": ["2 years", "3 years", "4 years", "1 year"], "answer": "2 years"},
    {"id": 13, "question": "Which department at CUSR focuses on research in environmental studies?", "options": ["Department of Environmental Sciences", "Department of Biotechnology", "Department of Geography", "Department of Physics"], "answer": "Department of Environmental Sciences"},
    {"id": 14, "question": "In which city is the Central University of Srinagar located?", "options": ["Srinagar", "Jammu", "Leh", "Kargil"], "answer": "Srinagar"},
    {"id": 15, "question": "What is the medium of instruction at CUSR?", "options": ["English", "Hindi", "Kashmiri", "Urdu"], "answer": "English"},
    {"id": 16, "question": "Which of the following is a core area of study in CUSR's Department of Computer Science?", "options": ["Artificial Intelligence", "Data Structures", "Networking", "All of the above"], "answer": "All of the above"},
    {"id": 17, "question": "Which of the following postgraduate courses does CUSR offer?", "options": ["MA in Economics", "MSc in Mathematics", "MTech in Computer Science", "All of the above"], "answer": "All of the above"},
    {"id": 18, "question": "What is the mode of examination for CUSR's entrance tests?", "options": ["Offline", "Online", "Both offline and online", "No exam, based on merit"], "answer": "Offline"},
    {"id": 19, "question": "Which document is required for the CUSR entrance exam application?", "options": ["Valid ID proof", "Caste certificate", "Marksheet of the last exam", "All of the above"], "answer": "All of the above"},
    {"id": 20, "question": "How can students apply for courses at Central University of Srinagar?", "options": ["Through online application portal", "Through offline submission", "Through CUCET", "Direct walk-in application"], "answer": "Through online application portal"}
]
jk_fire_emergency_service_questions = [
    {"id": 1, "question": "What is the primary function of the Jammu and Kashmir Fire and Emergency Service?", "options": ["Firefighting", "Rescue operations", "Disaster management", "All of the above"], "answer": "All of the above"},
    {"id": 2, "question": "What is the emergency number for fire and emergency services in Jammu and Kashmir?", "options": ["100", "102", "101", "104"], "answer": "101"},
    {"id": 3, "question": "What is the minimum age requirement for joining JK Fire & Emergency Service?", "options": ["18 years", "21 years", "25 years", "30 years"], "answer": "18 years"},
    {"id": 4, "question": "Which of the following is a key piece of equipment used by the Fire & Emergency Service?", "options": ["Fire engine", "Water tanker", "Ladder truck", "All of the above"], "answer": "All of the above"},
    {"id": 5, "question": "Where is the state headquarters of JK Fire & Emergency Service located?", "options": ["Jammu", "Srinagar", "Poonch", "Baramulla"], "answer": "Srinagar"},
    {"id": 6, "question": "What type of emergencies does JK Fire & Emergency Service handle?", "options": ["Fires", "Accidents", "Natural disasters", "All of the above"], "answer": "All of the above"},
    {"id": 7, "question": "Which of the following is an important safety measure in case of fire?", "options": ["Stay indoors", "Use a wet cloth to cover the mouth", "Do not use lifts", "All of the above"], "answer": "All of the above"},
    {"id": 8, "question": "Which type of fire extinguisher is used for electrical fires?", "options": ["Water extinguisher", "Foam extinguisher", "CO2 extinguisher", "Powder extinguisher"], "answer": "CO2 extinguisher"},
    {"id": 9, "question": "What is the primary cause of most fire accidents?", "options": ["Short circuits", "Gas leakage", "Carelessness", "All of the above"], "answer": "All of the above"},
    {"id": 10, "question": "How often should fire drills be conducted in workplaces and public buildings?", "options": ["Once a year", "Twice a year", "Once a month", "Every six months"], "answer": "Once a year"},
    {"id": 11, "question": "Which of the following are types of fire hazards that Fire & Emergency Services deal with?", "options": ["Chemical fires", "Electrical fires", "Forest fires", "All of the above"], "answer": "All of the above"},
    {"id": 12, "question": "What type of fire is caused by flammable liquids like petrol?", "options": ["Class A", "Class B", "Class C", "Class D"], "answer": "Class B"},
    {"id": 13, "question": "What does the term 'fire triangle' refer to?", "options": ["Heat, Oxygen, Fuel", "Fuel, Water, Oxygen", "Fuel, Heat, Smoke", "Water, Oxygen, Smoke"], "answer": "Heat, Oxygen, Fuel"},
    {"id": 14, "question": "What is the function of a fire hydrant?", "options": ["To supply water for firefighting", "To cool buildings", "To provide smoke evacuation", "To store fire extinguishers"], "answer": "To supply water for firefighting"},
    {"id": 15, "question": "Which of the following is a major responsibility of fire officers during an emergency?", "options": ["Assessing the fire hazard", "Evacuating people", "Fighting the fire", "All of the above"], "answer": "All of the above"},
    {"id": 16, "question": "Which is a key component in fire prevention?", "options": ["Proper maintenance of electrical equipment", "Avoiding open flames", "Avoiding overloading of circuits", "All of the above"], "answer": "All of the above"},
    {"id": 17, "question": "Which of the following measures can prevent fire accidents in kitchens?", "options": ["Avoiding unattended cooking", "Keeping flammable objects away from the stove", "Regularly checking gas connections", "All of the above"], "answer": "All of the above"},
    {"id": 18, "question": "What should you do if your clothes catch fire?", "options": ["Run to the nearest exit", "Stop, Drop, and Roll", "Jump into water", "Use a fire extinguisher"], "answer": "Stop, Drop, and Roll"},
    {"id": 19, "question": "Which department works closely with JK Fire & Emergency Service during a natural disaster?", "options": ["Police department", "Disaster management department", "Forest department", "Revenue department"], "answer": "Disaster management department"},
    {"id": 20, "question": "How can one contribute to fire safety awareness?", "options": ["Participating in fire drills", "Spreading awareness about fire safety", "Following safety procedures", "All of the above"], "answer": "All of the above"}
]
jee_questions = [
    {"id": 1, "question": "What is the formula for the area of a triangle?", "options": ["(1/2) * base * height", "(1/2) * perimeter * height", "base * height", "None of the above"], "answer": "(1/2) * base * height"},
    {"id": 2, "question": "In which of the following reactions, the rate of reaction depends on the concentration of the reactants?", "options": ["Zero-order reaction", "First-order reaction", "Second-order reaction", "All of the above"], "answer": "First-order reaction"},
    {"id": 3, "question": "What is the SI unit of electric current?", "options": ["Ampere", "Volt", "Ohm", "Coulomb"], "answer": "Ampere"},
    {"id": 4, "question": "Which of the following is an example of a non-renewable resource?", "options": ["Solar energy", "Wind energy", "Coal", "Biomass"], "answer": "Coal"},
    {"id": 5, "question": "What is the maximum number of electrons that can be accommodated in the 4th shell?", "options": ["32", "18", "2", "8"], "answer": "32"},
    {"id": 6, "question": "What is the chemical formula of water?", "options": ["H2O", "H2O2", "HO", "O2H"], "answer": "H2O"},
    {"id": 7, "question": "Which of the following is the correct Ohm's Law?", "options": ["V = I * R", "V = I / R", "R = V * I", "I = V / R"], "answer": "V = I * R"},
    {"id": 8, "question": "Which of the following is a vector quantity?", "options": ["Speed", "Distance", "Velocity", "Mass"], "answer": "Velocity"},
    {"id": 9, "question": "In the context of vectors, what does the dot product of two vectors give?", "options": ["A scalar quantity", "A vector quantity", "Neither", "Both"], "answer": "A scalar quantity"},
    {"id": 10, "question": "What is the value of the gravitational constant (G)?", "options": ["6.67 × 10⁻¹¹ N·m²/kg²", "9.8 m/s²", "1.6 × 10⁻¹⁹ C", "6.022 × 10²³"], "answer": "6.67 × 10⁻¹¹ N·m²/kg²"},
    {"id": 11, "question": "Which law states that the volume of a gas is inversely proportional to its pressure at constant temperature?", "options": ["Boyle's Law", "Charles's Law", "Avogadro's Law", "Gay-Lussac's Law"], "answer": "Boyle's Law"},
    {"id": 12, "question": "Which of the following is true for a galvanic cell?", "options": ["It converts chemical energy to electrical energy", "It converts electrical energy to chemical energy", "It works on the principle of electrolysis", "None of the above"], "answer": "It converts chemical energy to electrical energy"},
    {"id": 13, "question": "What is the principle behind a transformer?", "options": ["Faraday's Law of Induction", "Lenz's Law", "Ohm's Law", "Newton's Law"], "answer": "Faraday's Law of Induction"},
    {"id": 14, "question": "What is the relation between the velocity and wavelength of light?", "options": ["v = λ * f", "v = λ / f", "v = f * λ²", "None of the above"], "answer": "v = λ * f"},
    {"id": 15, "question": "Which of the following is the most abundant element in the Earth's crust?", "options": ["Oxygen", "Silicon", "Aluminum", "Iron"], "answer": "Oxygen"},
    {"id": 16, "question": "Which of the following properties of a wave is related to the energy it carries?", "options": ["Amplitude", "Frequency", "Wavelength", "Speed"], "answer": "Amplitude"},
    {"id": 17, "question": "What is the formula for centripetal force?", "options": ["F = mv²/r", "F = ma", "F = mg", "F = v²/r"], "answer": "F = mv²/r"},
    {"id": 18, "question": "Which of the following statements is true about the photoelectric effect?", "options": ["It is the emission of electrons from a metal surface when exposed to light", "It is the absorption of electrons by a metal surface", "It occurs when metals absorb heat", "None of the above"], "answer": "It is the emission of electrons from a metal surface when exposed to light"},
    {"id": 19, "question": "The atomic number of an element is equal to the number of which of the following?", "options": ["Electrons", "Protons", "Neutrons", "Isotopes"], "answer": "Protons"},
    {"id": 20, "question": "Which of the following is a characteristic of a monochromatic light source?", "options": ["It has only one wavelength", "It has multiple wavelengths", "It has no wavelength", "It is invisible to the human eye"], "answer": "It has only one wavelength"}
]
jkssb_si_questions = [
    {"id": 1, "question": "Who was the first Lieutenant Governor of Jammu & Kashmir after the revocation of Article 370?", "options": ["Girish Chandra Murmu", "Radha Krishna Mathur", "Satya Pal Malik", "K.K. Sharma"], "answer": "Girish Chandra Murmu"},
    {"id": 2, "question": "Which of the following is the highest peak in Jammu and Kashmir?", "options": ["Nanga Parbat", "Mount Harmukh", "Kailash", "Khardung La"], "answer": "Nanga Parbat"},
    {"id": 3, "question": "In which year did Jammu and Kashmir become a Union Territory?", "options": ["2019", "2020", "2021", "2018"], "answer": "2019"},
    {"id": 4, "question": "What is the capital of Jammu and Kashmir?", "options": ["Srinagar", "Jammu", "Leh", "Kargil"], "answer": "Srinagar"},
    {"id": 5, "question": "Who was the first Chief Minister of Jammu and Kashmir?", "options": ["Mehr Chand Mahajan", "Ghulam Mohammed Sadiq", "Sheikh Abdullah", "Farooq Abdullah"], "answer": "Mehr Chand Mahajan"},
    {"id": 6, "question": "Which river is the largest in Jammu and Kashmir?", "options": ["Jhelum", "Chenab", "Ravi", "Tungabhadra"], "answer": "Jhelum"},
    {"id": 7, "question": "What is the full form of the JKSSB?", "options": ["Jammu and Kashmir Service Selection Board", "Jammu and Kashmir Secondary School Board", "Jammu and Kashmir State Selection Bureau", "Jammu and Kashmir School Service Board"], "answer": "Jammu and Kashmir Service Selection Board"},
    {"id": 8, "question": "Which district in Jammu and Kashmir is known for saffron cultivation?", "options": ["Pulwama", "Anantnag", "Kupwara", "Baramulla"], "answer": "Pulwama"},
    {"id": 9, "question": "Which of the following is a prominent festival celebrated in Jammu & Kashmir?", "options": ["Diwali", "Lohri", "Baisakhi", "Eid-ul-Fitr"], "answer": "Eid-ul-Fitr"},
    {"id": 10, "question": "Which of the following languages is the official language of Jammu and Kashmir?", "options": ["Urdu", "Hindi", "English", "Kashmiri"], "answer": "Urdu"},
    {"id": 11, "question": "What is the currency of Jammu and Kashmir?", "options": ["Indian Rupee", "Pakistani Rupee", "Kashmiri Rupee", "US Dollar"], "answer": "Indian Rupee"},
    {"id": 12, "question": "The state of Jammu and Kashmir has how many districts?", "options": ["10", "20", "22", "26"], "answer": "22"},
    {"id": 13, "question": "Which is the largest city in Jammu and Kashmir by population?", "options": ["Srinagar", "Jammu", "Anantnag", "Baramulla"], "answer": "Srinagar"},
    {"id": 14, "question": "What is the primary industry of Jammu and Kashmir?", "options": ["Tourism", "Agriculture", "Education", "IT Industry"], "answer": "Agriculture"},
    {"id": 15, "question": "Which one of these is the traditional dress of Jammu and Kashmir?", "options": ["Kurta-Pajama", "Shalwar-Kameez", "Pheran", "Saree"], "answer": "Pheran"},
    {"id": 16, "question": "In which year did Jammu and Kashmir accede to India?", "options": ["1947", "1948", "1950", "1962"], "answer": "1947"},
    {"id": 17, "question": "What is the national flower of Jammu and Kashmir?", "options": ["Lotus", "Rose", "Jasmine", "Tulip"], "answer": "Lotus"},
    {"id": 18, "question": "Which is the famous handicraft of Jammu and Kashmir?", "options": ["Pashmina Shawls", "Kashmiri Carpets", "Kundan Jewelry", "Channapatna Toys"], "answer": "Pashmina Shawls"},
    {"id": 19, "question": "Which of the following is a famous tourist spot in Jammu & Kashmir?", "options": ["Leh", "Shimla", "Darjeeling", "Manali"], "answer": "Leh"},
    {"id": 20, "question": "Which organization conducts the JKSSB Sub Inspector examination?", "options": ["JKSSB", "UPSC", "SSC", "PSC"], "answer": "JKSSB"}
]
jkpsc_assistant_registrar_questions = [
    {"id": 1, "question": "What is the full form of JKPSC?", "options": ["Jammu and Kashmir Public Service Commission", "Jammu and Kashmir Professional Services Commission", "Jammu and Kashmir Public Selection Commission", "Jammu and Kashmir Public Sector Commission"], "answer": "Jammu and Kashmir Public Service Commission"},
    {"id": 2, "question": "Who appoints the Chairman of JKPSC?", "options": ["Governor of Jammu and Kashmir", "Chief Minister", "Home Minister", "Prime Minister"], "answer": "Governor of Jammu and Kashmir"},
    {"id": 3, "question": "When was JKPSC established?", "options": ["1957", "1960", "1947", "1963"], "answer": "1957"},
    {"id": 4, "question": "Which of the following is a primary function of JKPSC?", "options": ["Conducting recruitment exams", "Creating policies for Jammu and Kashmir", "Managing resources of Jammu and Kashmir", "Supervising education institutions"], "answer": "Conducting recruitment exams"},
    {"id": 5, "question": "What is the eligibility criterion for the JKPSC Assistant Registrar exam?", "options": ["Post-graduate degree", "Graduation degree", "PhD", "Intermediate"], "answer": "Graduation degree"},
    {"id": 6, "question": "The JKPSC Assistant Registrar exam is held for which of the following departments?", "options": ["Revenue", "Agriculture", "Higher Education", "Animal Husbandry"], "answer": "Higher Education"},
    {"id": 7, "question": "Which of the following is a key responsibility of an Assistant Registrar?", "options": ["Managing academic records", "Teaching students", "Conducting research", "Maintaining government funds"], "answer": "Managing academic records"},
    {"id": 8, "question": "Who is responsible for conducting the JKPSC Assistant Registrar exam?", "options": ["JKPSC", "Jammu and Kashmir University", "Department of Education", "Higher Education Department"], "answer": "JKPSC"},
    {"id": 9, "question": "What type of exam format does the JKPSC Assistant Registrar exam follow?", "options": ["Objective type", "Descriptive type", "Practical type", "Mixed type"], "answer": "Objective type"},
    {"id": 10, "question": "Which of the following subjects is commonly included in the JKPSC Assistant Registrar exam syllabus?", "options": ["General Studies", "Political Science", "Economics", "All of the above"], "answer": "All of the above"},
    {"id": 11, "question": "What is the age limit for candidates applying for the JKPSC Assistant Registrar exam?", "options": ["18-40 years", "20-40 years", "21-35 years", "22-40 years"], "answer": "21-40 years"},
    {"id": 12, "question": "The JKPSC Assistant Registrar exam is conducted for which type of posts?", "options": ["Government sector posts", "Private sector posts", "NGO sector posts", "International posts"], "answer": "Government sector posts"},
    {"id": 13, "question": "Which is the minimum educational qualification required for the JKPSC Assistant Registrar exam?", "options": ["Bachelor's degree", "Master's degree", "Intermediate", "Post-graduate degree"], "answer": "Bachelor's degree"},
    {"id": 14, "question": "What is the role of the Assistant Registrar in a university?", "options": ["Managing university records", "Assisting students with admissions", "Supervising faculty", "Maintaining financial accounts"], "answer": "Managing university records"},
    {"id": 15, "question": "How many papers are there in the JKPSC Assistant Registrar exam?", "options": ["Two", "Three", "Four", "Five"], "answer": "Two"},
    {"id": 16, "question": "Which of the following is part of the General Studies syllabus in the JKPSC Assistant Registrar exam?", "options": ["History of Jammu and Kashmir", "Geography of India", "Indian Polity", "All of the above"], "answer": "All of the above"},
    {"id": 17, "question": "Which body is responsible for the recruitment of Assistant Registrars in Jammu and Kashmir?", "options": ["JKPSC", "Jammu and Kashmir University", "State Government", "Union Government"], "answer": "JKPSC"},
    {"id": 18, "question": "In which city is the JKPSC headquartered?", "options": ["Srinagar", "Jammu", "Leh", "Kashmir"], "answer": "Jammu"},
    {"id": 19, "question": "What is the primary objective of JKPSC exams?", "options": ["To fill vacancies in government posts", "To regulate educational institutions", "To enforce laws", "To provide job training"], "answer": "To fill vacancies in government posts"},
    {"id": 20, "question": "What is the medium of instruction for the JKPSC Assistant Registrar exam?", "options": ["English", "Hindi", "Kashmiri", "Both English and Hindi"], "answer": "English"}
]
jkpsc_junior_assistant_questions = [
    {"id": 1, "question": "What is the full form of JKPSC?", "options": ["Jammu and Kashmir Public Service Commission", "Jammu and Kashmir Professional Services Commission", "Jammu and Kashmir Public Selection Commission", "Jammu and Kashmir Public Sector Commission"], "answer": "Jammu and Kashmir Public Service Commission"},
    {"id": 2, "question": "What is the role of a Junior Assistant in government offices?", "options": ["Managing correspondence", "Attending calls", "Supervising work staff", "Assisting in departmental tasks"], "answer": "Assisting in departmental tasks"},
    {"id": 3, "question": "Which of the following is a primary duty of a Junior Assistant?", "options": ["Maintaining files and records", "Conducting meetings", "Issuing public notices", "Organizing seminars"], "answer": "Maintaining files and records"},
    {"id": 4, "question": "What is the minimum educational qualification required for the JKPSC Junior Assistant exam?", "options": ["Graduation", "Intermediate", "Post-Graduation", "Diploma"], "answer": "Intermediate"},
    {"id": 5, "question": "The JKPSC Junior Assistant exam is held for recruitment in which sector?", "options": ["Government sector", "Private sector", "NGOs", "International organizations"], "answer": "Government sector"},
    {"id": 6, "question": "Which of the following skills is important for a Junior Assistant?", "options": ["Typing speed", "Accounting knowledge", "Communication skills", "All of the above"], "answer": "All of the above"},
    {"id": 7, "question": "What is the age limit for candidates applying for the JKPSC Junior Assistant exam?", "options": ["18-35 years", "20-40 years", "21-35 years", "18-40 years"], "answer": "18-40 years"},
    {"id": 8, "question": "Which of the following subjects is commonly included in the JKPSC Junior Assistant exam syllabus?", "options": ["General Studies", "Computer Applications", "English", "All of the above"], "answer": "All of the above"},
    {"id": 9, "question": "What is the typical exam pattern for the JKPSC Junior Assistant exam?", "options": ["Objective type", "Descriptive type", "Practical type", "Both objective and descriptive"], "answer": "Objective type"},
    {"id": 10, "question": "Which department conducts the JKPSC Junior Assistant exam?", "options": ["JKPSC", "Jammu and Kashmir University", "State Government", "Union Government"], "answer": "JKPSC"},
    {"id": 11, "question": "Which of the following is a key responsibility of a Junior Assistant in a government department?", "options": ["Helping in administrative tasks", "Managing finance", "Issuing licenses", "Conducting inspections"], "answer": "Helping in administrative tasks"},
    {"id": 12, "question": "The Junior Assistant exam is conducted by JKPSC for which of the following posts?", "options": ["Clerk", "Assistant Registrar", "Junior Assistant", "Supervisor"], "answer": "Junior Assistant"},
    {"id": 13, "question": "Which of the following is a component of the General Studies syllabus in the JKPSC Junior Assistant exam?", "options": ["History of Jammu and Kashmir", "Geography of India", "Current Affairs", "All of the above"], "answer": "All of the above"},
    {"id": 14, "question": "What type of computer knowledge is tested in the JKPSC Junior Assistant exam?", "options": ["Basic computer skills", "Word processing", "Spreadsheets", "All of the above"], "answer": "All of the above"},
    {"id": 15, "question": "Which of the following is required in the application form for the JKPSC Junior Assistant exam?", "options": ["Photograph", "Signature", "Educational certificates", "All of the above"], "answer": "All of the above"},
    {"id": 16, "question": "What is the syllabus for the General Knowledge paper in the JKPSC Junior Assistant exam?", "options": ["History, Geography, Polity", "Current Affairs", "Economics", "All of the above"], "answer": "All of the above"},
    {"id": 17, "question": "Which of the following is part of the 'English' section of the JKPSC Junior Assistant exam?", "options": ["Vocabulary", "Reading comprehension", "Grammar", "All of the above"], "answer": "All of the above"},
    {"id": 18, "question": "What is the purpose of the JKPSC Junior Assistant exam?", "options": ["To select candidates for government posts", "To train candidates for government roles", "To monitor job performance", "To evaluate the skill levels of candidates"], "answer": "To select candidates for government posts"},
    {"id": 19, "question": "How many papers are included in the JKPSC Junior Assistant exam?", "options": ["One", "Two", "Three", "Four"], "answer": "Two"},
    {"id": 20, "question": "Where is the JKPSC headquartered?", "options": ["Srinagar", "Jammu", "Leh", "Kashmir"], "answer": "Jammu"}
]
gate_questions = [
    {"id": 1, "question": "What is the full form of GATE?", "options": ["Graduate Aptitude Test in Engineering", "General Aptitude Test for Engineers", "Graduate Admission Test for Engineers", "General Admission Test in Engineering"], "answer": "Graduate Aptitude Test in Engineering"},
    {"id": 2, "question": "Which subjects are covered in the GATE exam?", "options": ["Engineering", "Mathematics", "General Aptitude", "All of the above"], "answer": "All of the above"},
    {"id": 3, "question": "How many papers are there in the GATE exam?", "options": ["One", "Two", "Three", "Four"], "answer": "Two"},
    {"id": 4, "question": "Which of the following is a mandatory requirement for appearing in GATE?", "options": ["Completion of BTech", "Completion of Post Graduation", "Completion of Diploma", "Completion of a Degree"], "answer": "Completion of a Degree"},
    {"id": 5, "question": "Which organization conducts the GATE exam?", "options": ["Indian Institutes of Technology", "Indian Institute of Science", "National Testing Agency", "University Grants Commission"], "answer": "Indian Institutes of Technology"},
    {"id": 6, "question": "What is the duration of the GATE exam?", "options": ["2 hours", "3 hours", "4 hours", "1 hour"], "answer": "3 hours"},
    {"id": 7, "question": "Which of the following topics is usually tested in the General Aptitude section of the GATE exam?", "options": ["Logical reasoning", "Mathematical reasoning", "Verbal ability", "All of the above"], "answer": "All of the above"},
    {"id": 8, "question": "What is the maximum number of marks a candidate can score in the GATE exam?", "options": ["100", "200", "300", "400"], "answer": "100"},
    {"id": 9, "question": "Which of the following subjects is part of the GATE syllabus for Computer Science Engineering?", "options": ["Data Structures", "Algorithm", "Operating Systems", "All of the above"], "answer": "All of the above"},
    {"id": 10, "question": "How is the GATE exam scored?", "options": ["Out of 100", "Out of 200", "Out of 300", "Out of 400"], "answer": "Out of 100"},
    {"id": 11, "question": "How many sections are there in the GATE exam?", "options": ["1", "2", "3", "4"], "answer": "2"},
    {"id": 12, "question": "Which of the following is NOT a feature of the GATE exam?", "options": ["Multiple-choice questions", "Numerical answer type questions", "Descriptive answer questions", "Multiple sessions"], "answer": "Descriptive answer questions"},
    {"id": 13, "question": "What is the mode of the GATE exam?", "options": ["Online", "Offline", "Both", "None"], "answer": "Online"},
    {"id": 14, "question": "In which year did the GATE exam first take place?", "options": ["1984", "1992", "2000", "2005"], "answer": "1984"},
    {"id": 15, "question": "What is the application fee for the GATE exam?", "options": ["Rs. 500", "Rs. 750", "Rs. 1000", "Rs. 1500"], "answer": "Rs. 1000"},
    {"id": 16, "question": "Can GATE scores be used for recruitment in public sector companies?", "options": ["Yes", "No", "Only for government jobs", "Only for teaching positions"], "answer": "Yes"},
    {"id": 17, "question": "What type of questions does the GATE exam include?", "options": ["Multiple Choice Questions", "Numerical Answer Questions", "Both", "None of the above"], "answer": "Both"},
    {"id": 18, "question": "Which of the following is a benefit of qualifying for the GATE exam?", "options": ["Admission to postgraduate programs", "Job opportunities in public sector undertakings", "Scholarships", "All of the above"], "answer": "All of the above"},
    {"id": 19, "question": "What is the validity period of a GATE score?", "options": ["1 year", "2 years", "3 years", "4 years"], "answer": "3 years"},
    {"id": 20, "question": "Which of the following subjects is part of the GATE exam syllabus for Electrical Engineering?", "options": ["Circuit Theory", "Electromagnetic Fields", "Power Systems", "All of the above"], "answer": "All of the above"}
]

@app.route('/exam')
def indexexam():
    return render_template('selectexam.html')

@app.route('/test/<test_type>')
def test(test_type):
    if test_type == 'Web Development':
        questions = webdev_questions
    elif test_type == 'Machine Learning':
        questions = ml_questions
    elif test_type == 'JKSSB':
        questions = jkssb_questions
    elif test_type == 'MBBS':
        questions = mbbs_questions
    elif test_type == 'JKPSI':
        questions = jkpsi_questions
    elif test_type == 'CUSR (Central University of Srinagar)':
        questions = cusr_entrance_questions
    elif test_type == 'JK Fire & Emergency Service':
        questions = jk_fire_emergency_service_questions
    elif test_type == 'JEE':
        questions = jee_questions
    elif test_type == 'JKSSB Sub Inspector':
        questions = jkssb_si_questions
    elif test_type == 'JKPSC Assistant Registrar':
        questions = jkpsc_assistant_registrar_questions
    elif test_type == 'JKPSC Junior Assistant':
        questions = jkpsc_junior_assistant_questions
    elif test_type == 'Gate':
        questions = gate_questions
    else:
        return redirect(url_for('indexexam'))  # Redirect if test_type is invalid

    # Pass test_type to the template
    return render_template('questions.html', questions=questions, test_type=test_type)


@app.route('/submit/<test_type>', methods=['POST'])
def submit(test_type):
    if test_type == 'Web Development':
        questions = webdev_questions
    elif test_type == 'Machine Learning':
        questions = ml_questions
    elif test_type == 'JKSSB':
        questions = jkssb_questions
    elif test_type == 'MBBS':
        questions = mbbs_questions
    elif test_type == 'JKPSI':
        questions = jkpsi_questions
    elif test_type == 'CUSR (Central University of Srinagar)':
        questions = cusr_entrance_questions
    elif test_type == 'JK Fire & Emergency Service':
        questions = jk_fire_emergency_service_questions
    elif test_type == 'JEE':
        questions = jee_questions
    elif test_type == 'JKSSB Sub Inspector':
        questions = jkssb_si_questions
    elif test_type == 'JKPSC Assistant Registrar':
        questions = jkpsc_assistant_registrar_questions
    elif test_type == 'JKPSC Junior Assistant':
        questions = jkpsc_junior_assistant_questions
    elif test_type == 'GATE':
        questions = gate_questions
    else:
        return redirect(url_for('indexexam'))
    
    score = 0
    for question in questions:
        user_answer = request.form.get(f'question_{question["id"]}')
        if user_answer == question['answer']:
            score += 1
    
    return render_template('result.html', score=score, total=len(questions), test_type=test_type)


















































import os
import re
import pickle
import warnings

import docx
import PyPDF2
import numpy as np
from docx import Document
from flask import Flask, render_template, request, redirect, url_for
from pdfminer.high_level import extract_text as extract_pdf_text
from resume_encoder import encode_resume, job_index
from werkzeug.utils import secure_filename

# ---------------------------
#  BASIC CONFIG & FLASK APP
# ---------------------------
warnings.simplefilter(action='ignore', category=FutureWarning)

app.config['ALLOWED_EXTENSIONS'] = {'pdf', 'docx', 'txt'}

@lru_cache(maxsize=1)
def classic_models():
    # The classifier is distributed separately from the public repository.
    classifier = ROOT / "clf.pkl"
    if not classifier.exists():
        return None
    models = []
    for path in (classifier, ROOT / "tfidf.pkl", ROOT / "encoder.pkl"):
        with path.open("rb") as source:
            models.append(pickle.load(source))
    return models

MAX_CANDIDATE_JOBS = 50      # skill-based filtering ke baad jitne jobs pe AI chalega
MAX_FALLBACK_JOBS = 200      # agar skills na mile, itne jobs tak hi compare karenge

# ---------------------------
#  HELPER: CLEAN RESUME TEXT
# ---------------------------
def cleanResume(txt):
    cleanText = re.sub(r'http\S+\s', ' ', txt)
    cleanText = re.sub(r'RT|cc', ' ', cleanText)
    cleanText = re.sub(r'#\S+\s', ' ', cleanText)
    cleanText = re.sub(r'@\S+', '  ', cleanText)
    cleanText = re.sub(r'[%s]' % re.escape(r"""!"#$%&'()*+,-./:;<=>?@[\]^_`{|}~"""), ' ', cleanText)
    cleanText = re.sub(r'[^\x00-\x7f]', ' ', cleanText)
    cleanText = re.sub(r'\s+', ' ', cleanText)
    return cleanText

# ---------------------------
#  OLD FILE EXTRACTORS (KEPT)
# ---------------------------
def extract_text_from_pdf(file):
    pdf_reader = PyPDF2.PdfReader(file)
    text = ''
    for page in pdf_reader.pages:
        text += page.extract_text()
    return text

def extract_text_from_docx(file):
    doc = docx.Document(file)
    text = ''
    for paragraph in doc.paragraphs:
        text += paragraph.text + '\n'
    return text

def extract_text_from_txt(file):
    try:
        text = file.read().decode('utf-8')
    except UnicodeDecodeError:
        text = file.read().decode('latin-1')
    return text

def handle_file_upload(uploaded_file):
    file_extension = uploaded_file.filename.split('.')[-1].lower()
    if file_extension == 'pdf':
        text = extract_text_from_pdf(uploaded_file)
    elif file_extension == 'docx':
        text = extract_text_from_docx(uploaded_file)
    elif file_extension == 'txt':
        text = extract_text_from_txt(uploaded_file)
    else:
        raise ValueError("Unsupported file type. Please upload a PDF, DOCX, or TXT file.")
    return text

# ---------------------------
#  PREDICT CATEGORY
# ---------------------------
def pred(input_resume):
    models = classic_models()
    if models is None:
        return None, None
    svc_model, tfidf, le = models
    cleaned_text = cleanResume(input_resume)
    vectorized_text = tfidf.transform([cleaned_text]).toarray()
    predicted_category = svc_model.predict(vectorized_text)
    predicted_category_name = le.inverse_transform(predicted_category)
    return predicted_category_name[0], predicted_category  # predicted_category is label array

# ---------------------------
#  ATS SCORE (KEYWORD-BASED)
# ---------------------------
def calculate_ats_score(resume_text, job_keywords):
    if len(job_keywords) == 0:
        return 0.0
    
    match_count = sum(1 for keyword in job_keywords if keyword.lower() in resume_text.lower())

    if match_count == 0:
        return 0.0

    ats_score = (match_count / len(job_keywords)) * 100
    if isinstance(ats_score, (int, float)):
        return round(ats_score, 2)
    else:
        return 0.0

# ---------------------------
#  ATS SCORE (MODEL-BASED)
# ---------------------------
def calculate_model_ats_score(prediction_score):
    # You were already using a list like [0.85]
    if isinstance(prediction_score, (list, np.ndarray)):
        if len(prediction_score) > 0:
            confidence_score = max(prediction_score)
            if isinstance(confidence_score, (int, float)):
                ats_score = confidence_score * 100
                return round(ats_score, 2)
            else:
                return 0.0
        else:
            return 0.0
    else:
        return 0.0

# ---------------------------
#  EXTRACTION: EXPERIENCE / SKILLS (SIMPLE)
# ---------------------------
def extract_experience(text):
    experience = re.findall(r'(\d+)\s?years?\s?(of\s?experience)?', text, re.IGNORECASE)
    return experience

def extract_skills(text):
    skills = re.findall(r'\b(Python|Java|C\+\+|JavaScript|SQL|HTML|CSS)\b', text, re.IGNORECASE)
    return skills

# ------------------------------------------
#  SEMANTIC MATCHING (SentenceTransformer)
# ------------------------------------------
SKILLS_LIST = [
    'python', 'pandas', 'numpy', 'scipy', 'scikit-learn', 'matplotlib', 'sql', 'java', 'javascript',
    'jquery', 'machine learning', 'regression', 'svm', 'naive bayes', 'knn', 'random forest',
    'decision trees', 'boosting', 'cluster analysis', 'word embedding', 'sentiment analysis',
    'natural language processing', 'nlp', 'dimensionality reduction', 'topic modelling', 'lda',
    'nmf', 'pca', 'neural nets', 'mysql', 'sqlserver', 'cassandra', 'hbase', 'elasticsearch',
    'd3.js', 'dc.js', 'plotly', 'kibana', 'ggplot', 'tableau', 'regular expression', 'html',
    'css', 'angular', 'logstash', 'kafka', 'flask', 'git', 'docker', 'computer vision', 'opencv',
    'deep learning', 'testing', 'windows xp', 'database testing', 'aws', 'django', 'selenium',
    'jira', 'c++', 'r', 'excel', 'power bi', 'gcp', 'azure',
    'mern', 'nextjs', 'react', 'nodejs', 'express', 'mongodb'
]

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in app.config['ALLOWED_EXTENSIONS']

def extract_text_from_file(filepath):
    """
    Extracts text from a .pdf, .docx or .txt file using robust libraries.
    This is the unified extractor used by the ONE upload flow.
    """
    file_extension = filepath.split('.')[-1].lower()
    text = ""
    try:
        if file_extension == "pdf":
            text = extract_pdf_text(filepath)
        elif file_extension == "docx":
            doc = Document(filepath)
            text = "\n".join([p.text for p in doc.paragraphs])
        elif file_extension == "txt":
            with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
                text = f.read()
        else:
            return "Error: Unsupported file format."
        return text.strip() if text.strip() else "Error: Extracted text is empty."
    except Exception as e:
        print(f"Error during text extraction from {filepath}: {e}")
        return "Error: Could not read file."

def extract_skills_from_text(text):
    """Extracts skills from a given text using the predefined SKILLS_LIST."""
    if not isinstance(text, str):
        return set()
    skill_pattern = r'\b(' + '|'.join(re.escape(skill) for skill in SKILLS_LIST) + r')\b'
    found_skills = re.findall(skill_pattern, text.lower())
    return set(found_skills)

def rank_jobs(resume_text, top_n=5, semantic_weight=0.7, skill_weight=0.3):
    """
    Faster + balanced:
    1) Pehle skill overlap se shortlist banata hai
    2) Sirf shortlisted jobs pe SentenceTransformer similarity chalata hai
    3) Top-N best matches return karta hai
    """
    jobs, job_embeddings = job_index()

    if not isinstance(resume_text, str) or not resume_text.strip():
        return []

    # --- STEP 1: User skills nikaalo (from SKILLS_LIST) ---
    user_skills = extract_skills_from_text(resume_text)
    num_jobs = len(jobs)

    # --- STEP 2: Skill overlap based filtering ---
    candidate_indices = []

    if user_skills:
        overlaps = []
        for i, job_row in enumerate(jobs):
            job_skills = set(job_row['skills'])
            overlap_count = len(user_skills.intersection(job_skills))
            if overlap_count > 0:
                overlaps.append((i, overlap_count))

        # Agar kuch jobs me overlap mila
        if overlaps:
            # Highest overlap wale jobs upar
            overlaps.sort(key=lambda x: x[1], reverse=True)
            candidate_indices = [idx for idx, _ in overlaps[:MAX_CANDIDATE_JOBS]]

    # Agar skills empty hain ya overlap nahi mila → fallback
    if not candidate_indices:
        max_jobs = min(num_jobs, MAX_FALLBACK_JOBS)
        candidate_indices = list(range(max_jobs))

    resume_embedding = encode_resume(resume_text)
    cosine_scores = job_embeddings[candidate_indices] @ resume_embedding

    best_jobs = []

    for pos, job_idx in enumerate(candidate_indices):
        job_row = jobs[job_idx]

        semantic_score = cosine_scores[pos].item()

        job_skills = set(job_row['skills'])
        matching_skills = user_skills.intersection(job_skills)

        # Skill score: 0–1
        skill_score = len(matching_skills) / len(job_skills) if len(job_skills) > 0 else 0.0

        # Hybrid score
        weighted_score = (semantic_score * semantic_weight) + (skill_score * skill_weight)

        desc = job_row['job_description']
        if isinstance(desc, str):
            snippet = desc[:200] + '...' if len(desc) > 200 else desc
        else:
            snippet = ""

        best_jobs.append({
            'score': round(weighted_score * 100, 2),
            'title': job_row['job_title'],
            'matching_skills': sorted(list(matching_skills)),
            'description': snippet
        })

    # --- STEP 4: Final sorting & Top 5 ---
    best_jobs.sort(key=lambda x: x['score'], reverse=True)

    return best_jobs[:top_n]

# ---------------------------
#  ROUTES
# ---------------------------


@app.route('/resume', methods=['GET', 'POST'])
def handle_resume():
    if request.method == 'POST':
        file = request.files.get('resume')
        if not file or file.filename == '':
            error = "Please upload a resume file."
            return render_template('resume.html', error=error)

        if not allowed_file(file.filename):
            error = "Unsupported file type. Please upload a PDF, DOCX, or TXT file."
            return render_template('resume.html', error=error)

        filename = secure_filename(file.filename)
        suffix = "." + file.filename.rsplit(".", 1)[-1].lower()
        with tempfile.NamedTemporaryFile(suffix=suffix) as upload:
            file.save(upload)
            upload.flush()
            resume_text = extract_text_from_file(upload.name)
        MIN_TEXT_LENGTH = 50

        if isinstance(resume_text, str) and ("Error" in resume_text or len(resume_text) < MIN_TEXT_LENGTH):
            error_msg = f"Failed to extract sufficient text from {filename}. The file might be empty, corrupted, or a scanned/image-based PDF. Please use a text-based file."
            return render_template('resume.html', error=error_msg)

        # ----------------- CLASSIC ATS PART -----------------
        job_keywords = ['python', 'machine learning', 'data science']  # Example keywords
        ats_score_keywords = calculate_ats_score(resume_text, job_keywords)

        # You previously used a dummy prediction_score [0.85]
        prediction_score = [0.85]
        ats_score_model = calculate_model_ats_score(prediction_score)

        experience = extract_experience(resume_text)
        skills = extract_skills(resume_text)
        category, _ = pred(resume_text)

        # ----------------- FUTURISTIC AI MATCH PART -----------------
        ranked_results = rank_jobs(resume_text)

        ai_text_extraction = "✓ Complete"
        ai_embeddings = "✓ Generated"
        ai_matching = "✓ Processed"

        return render_template(
            'resume.html',
            category=category,
            ats_score_keywords=ats_score_keywords,
            ats_score_model=ats_score_model,
            experience=experience,
            skills=skills,
            resume_text=resume_text,
            error=None,
            results=ranked_results,
            ai_text_extraction=ai_text_extraction,
            ai_embeddings=ai_embeddings,
            ai_matching=ai_matching,
            ai_matches=ranked_results
        )

    # GET request – just show empty page
    return render_template('resume.html')




































































































































# async function sendMessage() {
#     const userInput = document.getElementById("user-input");
#     const message = userInput.value.trim();

#     if (!message) return;

#     displayMessage(message, "user");

#     try {
#         const response = await fetch("/chat", {
#             method: "POST",
#             headers: { "Content-Type": "application/json" },
#             body: JSON.stringify({ message }),
#         });

#         const data = await response.json();
#         if (!response.ok) throw new Error(data.error || "Server error");

#         if (Array.isArray(data.response)) {
#             // Display multiple notifications
#             data.response.forEach((notif) => {
#                 displayMessage(`${notif.text} <a href="${notif.link}" target="_blank">View</a>`, "bot");
#             });
#         } else {
#             displayMessage(data.response, "bot");
#         }
#     } catch (error) {
#         console.error("Chat error:", error);
#         displayMessage("Error: " + error.message, "error");
#     }

#     userInput.value = "";
# }

# this dchfcvgshjaldkjn;bhlbka;LJn/b.hkadsljn/b.h kqlsA:DJn/bh.bkql;as/jhkqwlD:ASnj/b.b bknd;skan/jb.j ,sklSAK/jb.hjksbjdlADKns/jkbc. hkda/klnsjzb.chbdkl:AN?jb.b.bkdasn/jzbk.j hkdjANLJS/bz.jhbkcjd/NSJbz.hjkdlkjSN/bzh..kd:JLn/sjbz.h,kd/anjs
import json
# import torch
import random
import re
import urllib3
from datetime import datetime
from flask import Flask, request, jsonify
# from model import NeuralNet
# from nltk_utils import bag_of_words, tokenize
import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin



import json
import random
import re
import urllib3
from datetime import datetime
from flask import Flask, request, jsonify
import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin


import os


from groq import Groq
import os

client = Groq() if os.getenv("GROQ_API_KEY") else None

def ask_llm(user_message: str) -> str:
    """
    Sends the user's question to Groq Llama 3.3 70B
    and returns the AI's answer as plain text.
    """
    if client is None:
        return "AI chat is currently unavailable."
    try:
        completion = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are JKStream AI Assistant. "
                        "You MUST answer ONLY questions related to: "
                        "government exams, private jobs, notifications, syllabus, eligibility, results, "
                        "career guidance, and preparation. "
                        "If the user asks about ANY other topic, you MUST reply: "
                        "Amaan has only allowed me to assist you with exam and job related queries.' "
                        "Never break this rule. "
                        "Always answer in simple English ."
                        # "with light Hindi/Urdu mix"
                    ),
                },
                {"role": "user", "content": user_message},
            ],
        )

        return completion.choices[0].message.content

    except Exception as e:
        print("Groq error:", str(e))
        return "Sorry, error aagaya. Thodi der baad try karna."


# Disable SSL warnings
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Load model
# device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')

# FILE = "data.pth"
# data = torch.load(FILE)

# input_size = data["input_size"]
# hidden_size = data["hidden_size"]
# output_size = data["output_size"]
# all_words = data['all_words']
# tags = data['tags']
# model_state = data["model_state"]

# model = NeuralNet(input_size, hidden_size, output_size).to(device)
# model.load_state_dict(model_state)
# model.eval()

# with open('intents.json', 'r') as json_data:
#     intents = json.load(json_data)

bot_name = "Amaan"

def fetch_notifications():
    """Scrapes latest JKPSC notifications"""
    base_url = "http://www.jkpsc.nic.in/"
    try:
        response = requests.get(base_url, timeout=15, verify=False)
        soup = BeautifulSoup(response.content, 'html.parser')
        notifications = []

        for item in soup.select('.notificationnews.myBox li:not([style*="display: none"])'):
            link = item.find('a')
            if link and link.text.strip():
                text = re.sub(r'\d{2}/\d{2}/\d{4}', '', link.text).strip()
                if any(keyword in text.lower() for keyword in ['exam', 'admit', 'result', 'syllabus']):
                    notifications.append({
                        "text": text,
                        "link": urljoin(base_url, link['href']),
                        "date": datetime.now().strftime("%d/%m/%Y")
                    })

        return notifications[:5]  # Return top 5 notifications

    except Exception as e:
        print(f"Scraping error: {str(e)}")
        return None

import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin
from datetime import datetime
import re

def fetch_notifications_jkssb():
    """Scrapes latest JKSSB notifications with document download links"""
    base_url = "https://jkssb.nic.in/"
    target_url = urljoin(base_url, "Whatsnew.html")

    try:
        response = requests.get(target_url, timeout=15, verify=False)
        soup = BeautifulSoup(response.content, 'html.parser')
        notifications = []

        # Select all relevant links
        links = soup.select("td a.linkText")

        for link in links[:7]:  # Limit to first 7
            text = link.text.strip()
            document_url = urljoin(base_url, link.get('href').replace("..", ""))

            notifications.append({
                "text": text,
                "link": document_url,
                "date": datetime.now().strftime("%d/%m/%Y")
            })

        return notifications

    except Exception as e:
        print(f"Scraping error: {str(e)}")
        return None


def fetch_neet_notifications():
    """Scrapes all NEET 2025 notifications with document download links"""
    base_url = "https://neet.nta.nic.in/"
    try:
        response = requests.get(base_url, timeout=15, verify=False)
        soup = BeautifulSoup(response.content, 'html.parser')
        notifications = []

        # Select <ul><li><a> structure for NEET notifications
        links = soup.select("div.vc_tta-panel-body div.gen-list ul li a")

        for link in links:  # Scraping all available notifications
            text = link.text.strip()
            document_url = link.get('href')

            # Make sure it's a valid absolute URL
            if document_url and document_url.startswith('http'):
                notifications.append({
                    "text": text,
                    "link": document_url,
                    "date": datetime.now().strftime("%d/%m/%Y")
                })

        return notifications

    except Exception as e:
        print(f"Scraping error: {str(e)}")
        return None



def fetch_jee_notifications():
    """Scrapes all JEE notifications with document download links"""
    base_url = "https://jeemain.nta.nic.in/"
    try:
        # Send a request to the JEE notifications page
        response = requests.get(base_url, timeout=15, verify=False)
        soup = BeautifulSoup(response.content, 'html.parser')
        notifications = []

        # Select <ul><li><a> structure for JEE notifications (assumed)
        links = soup.select("div.vc_tta-panel-body div.gen-list ul li a")

        for link in links:  # Scraping all available notifications
            text = link.text.strip()
            document_url = link.get('href')

            # Ensure the URL is valid
            if document_url and document_url.startswith('http'):
                notifications.append({
                    "text": text,
                    "link": document_url,
                    "date": datetime.now().strftime("%d/%m/%Y")
                })

        return notifications

    except Exception as e:
        print(f"Scraping error: {str(e)}")
        return None


def format_notifications(notifications):
    """Formats notifications into an HTML format with clickable 'Download' links."""
    response = "\n📢 <b>Latest Official Updates:</b><br><br>"  # Added HTML tags for bold and line breaks
    
    for i, notif in enumerate(notifications[:5], start=1):
        text = notif['text']
        date = notif.get('date', 'N/A')
        link = notif['link']
        
        response += f"{i}. {text}<br>   📅 {date}<br>  🔗 <a href='{link}' target='_blank'>Download</a><br><br>"
    
    return response




# @app.route("/chat", methods=["POST"])
# def chat():
#     """Handles chatbot interactions"""
#     try:
#         user_message = request.json.get("message", "").lower().strip()

#         if not user_message:
#             return jsonify({"response": "Please enter a valid question"})

#         # Model processing
#         sentence = tokenize(user_message)
#         X = bag_of_words(sentence, all_words)
#         X = X.reshape(1, X.shape[0])
#         X = torch.from_numpy(X).to(device)

#         output = model(X)
#         _, predicted = torch.max(output, dim=1)
#         tag = tags[predicted.item()]
#         probs = torch.softmax(output, dim=1)
#         prob = probs[0][predicted.item()]

#         # Handling notifications
#         jkpsc = ['jkpsc']
#         jkssb = ['jkssb']
#         neet = ['neet', 'medical']
#         jee = ['jee', 'engineering']
#         if any(keyword in user_message for keyword in jkpsc):
#             notifications = fetch_notifications()
#             if notifications:
#                 return jsonify({
#                     "response": format_notifications(notifications),
#                     "type": "exam_updates"
#                 })
#             return jsonify({
#                 "response": "No recent exam updates found. Check the official website: http://jkpsc.nic.in",
#                 "type": "error"
#             })
#         if any(keyword in user_message for keyword in jkssb):
#             notifications = fetch_notifications_jkssb()
#             if notifications:
#                 return jsonify({
#                     "response": format_notifications(notifications),
#                     "type": "exam_updates"
#                 })
#             return jsonify({
#                 "response": "No recent exam updates found. Check the official website: http://jkpsc.nic.in",
#                 "type": "error"
#             }) 
#         if any(keyword in user_message for keyword in neet):
#             notifications = fetch_neet_notifications()
#             if notifications:
#                 return jsonify({
#                     "response": format_notifications(notifications),
#                     "type": "exam_updates"
#                 })
#             return jsonify({
#                 "response": "No recent exam updates found. Check the official website: http://jkpsc.nic.in",
#                 "type": "error"
#             }) 
#         if any(keyword in user_message for keyword in jee):
#             notifications = fetch_jee_notifications()
#             if notifications:
#                 return jsonify({
#                     "response": format_notifications(notifications),
#                     "type": "exam_updates"
#                 })
#             return jsonify({
#                 "response": "No recent exam updates found. Check the official website: http://jkpsc.nic.in",
#                 "type": "error"
#             }) 

#         # Intent matching
#         if prob.item() > 0.65:
#             for intent in intents['intents']:
#                 if tag == intent["tag"]:
#                     if tag == "notifications":
#                         notifications = fetch_notifications()
#                         if notifications:
#                             return jsonify({"response": format_notifications(notifications)})
#                         return jsonify({"response": "⚠️ Couldn't fetch updates. Try visiting: http://jkpsc.nic.in"})

#                     return jsonify({"response": random.choice(intent['responses'])})

#         return jsonify({"response": "I am still in my learning phase. Ask me about:\n- Latest JKSSB exam updates\n- Give me Updates on JKPSC\n- How to crack interview...."})

#     except Exception as e:
#         print(f"Chat error: {str(e)}")
#         return jsonify({"response": "Service temporarily unavailable. Please try again later."}), 500


def is_exam_or_job_query(msg: str) -> bool:
    allowed_keywords = [
        "jkpsc", "jkssb", "neet", "jee", "job", "jobs", "recruitment",
        "exam", "syllabus", "result", "admit", "eligibility",
        "government job", "private job", "vacancy", "notifications",
        "psc", "ssb", "nta", "paper", "cutoff", "selection","made", "kisne", "how can you help me"
    ]

    msg = msg.lower()
    return any(key in msg for key in allowed_keywords)




@app.route("/chat", methods=["POST"])
def chat():
    try:
        user_message = request.json.get("message", "").strip()

        if not user_message:
            return jsonify({"response": "Please enter a valid message."})

        user_lower = user_message.lower()

        # 1️⃣ STOP all unrelated topics BEFORE ANYTHING ELSE
        if not is_exam_or_job_query(user_lower):
            return jsonify({
                "response": "Sorry! Amaan has allowed me to assist only with exam and job-related queries.",
                "type": "restricted"
            })

        # 2️⃣ SPECIAL HANDLING (SCRAPING TOOLS)

        if "jkpsc" in user_lower:
            notifications = fetch_notifications()
            if notifications:
                return jsonify({
                    "response": format_notifications(notifications),
                    "type": "exam_updates"
                })
            return jsonify({
                "response": "No recent JKPSC updates found.",
                "type": "exam_updates"
            })

        if "jkssb" in user_lower:
            notifications = fetch_notifications_jkssb()
            if notifications:
                return jsonify({
                    "response": format_notifications(notifications),
                    "type": "exam_updates"
                })
            return jsonify({
                "response": "No recent JKSSB updates found.",
                "type": "exam_updates"
            })

        if "neet" in user_lower or "medical" in user_lower:
            notifications = fetch_neet_notifications()
            if notifications:
                return jsonify({
                    "response": format_notifications(notifications),
                    "type": "exam_updates"
                })

        if "jee" in user_lower or "engineering" in user_lower:
            notifications = fetch_jee_notifications()
            if notifications:
                return jsonify({
                    "response": format_notifications(notifications),
                    "type": "exam_updates"
                })

        # 3️⃣ DEFAULT → ASK LLM (ONLY IF TOPIC ALLOWED)
        ai_answer = ask_llm(user_message)
        return jsonify({
            "response": ai_answer,
            "type": "ai_answer"
        })

    except Exception as e:
        print(f"Chat error: {str(e)}")
        return jsonify({
            "response": "Service temporarily unavailable. Please try again later.",
            "type": "error"
        }), 500












# import json
# import torch
# import random
# import requests
# from flask import Flask, request, jsonify
# from bs4 import BeautifulSoup
# from model import NeuralNet
# from nltk_utils import bag_of_words, tokenize


# # Load model and data
# device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')

# FILE = "data.pth"
# data = torch.load(FILE)

# input_size = data["input_size"]
# hidden_size = data["hidden_size"]
# output_size = data["output_size"]
# all_words = data['all_words']
# tags = data['tags']
# model_state = data["model_state"]

# model = NeuralNet(input_size, hidden_size, output_size).to(device)
# model.load_state_dict(model_state)
# model.eval()

# with open('intents.json', 'r') as json_data:
#     intents = json.load(json_data)

# bot_name = "Amaan"

# def fetch_jkpsc_notifications():
#     """Scrape latest notifications from JKPSC website."""
#     url = "http://www.jkpsc.nic.in/"
#     headers = {"User-Agent": "Mozilla/5.0"}
    
#     try:
#         response = requests.get(url, headers=headers)
#         response.raise_for_status()
        
#         soup = BeautifulSoup(response.text, "html.parser")
#         notifications = soup.select("ul.notificationnews.myBox li a[visible='true']")
        
#         latest_notifications = []
#         for item in notifications:
#             link = url + item["href"] if item["href"].startswith("Pdf/") else item["href"]
#             text = item.text.strip()
#             latest_notifications.append({"text": text, "link": link})
        
#         return latest_notifications if latest_notifications else [{"text": "No new notifications found."}]
    
#     except Exception as e:
#         return [{"text": f"Error fetching notifications: {str(e)}"}]

# @app.route("/chat", methods=["POST"])
# def chat():
#     user_message = request.json.get("message")
#     if not user_message:
#         return jsonify({"error": "Empty message"}), 400

#     if "jkpsc" in user_message.lower() or "latest notifications" in user_message.lower():
#         latest_notifications = fetch_jkpsc_notifications()
#         return jsonify({"response": latest_notifications})

#     sentence = tokenize(user_message)
#     X = bag_of_words(sentence, all_words)
#     X = X.reshape(1, X.shape[0])
#     X = torch.from_numpy(X).to(device)

#     output = model(X)
#     _, predicted = torch.max(output, dim=1)

#     tag = tags[predicted.item()]
#     probs = torch.softmax(output, dim=1)
#     prob = probs[0][predicted.item()]

#     if prob.item() > 0.75:
#         for intent in intents['intents']:
#             if tag == intent["tag"]:
#                 response = random.choice(intent['responses'])
#                 return jsonify({"response": response})
#     else:
#         return jsonify({"response": "I do not understand... Write a full question."})










































































from flask import Flask, render_template, request, jsonify
import tesserocr
from PIL import Image, ImageOps, ImageFilter
import pypdfium2 as pdfium
import os
import re
import subprocess
from io import BytesIO


def read_ocr_image(image):
    data_dir = os.getenv("TESSDATA_PREFIX") or str(ROOT / "models" / "tessdata")
    with tesserocr.PyTessBaseAPI(path=data_dir, lang="eng", psm=tesserocr.PSM.SINGLE_BLOCK) as engine:
        engine.SetImage(preprocess_image(image))
        return clean_ocr_text(engine.GetUTF8Text())


def preprocess_image(img):
    """Preprocess image by converting to grayscale, enhancing contrast, and sharpening."""
    try:
        img = img.convert("L")  # Grayscale
        img = ImageOps.autocontrast(img)  # Enhance contrast
        img = img.filter(ImageFilter.SHARPEN)  # Sharpen
        return img
    except Exception as e:
        app.logger.error(f"Image preprocessing error: {str(e)}")
        raise

def clean_ocr_text(text):
    """Clean OCR output by removing unwanted characters."""
    text = re.sub(r'[^\w\s.,!?@#&$*()\-+=]+', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def get_model_response(user_input):
    """Get AI model summary from Ollama models."""
    # command = ["ollama", "run", "qwen2.5:0.5b", "summarize this text or provide me the answer if this text contains the questons: " + user_input]
    # command = ["ollama", "run", "deepseek-r1:1.5b", "summarize this text or provide me the answer if this text contains the questons: " + user_input]
    command = ["ollama", "run", "kartikm7/indian-lawen2-1.5b:latest", "summarize this text or provide me the answer if this text contains the questons: " + user_input]
    
    try:
        result = subprocess.run(
            command,
            input=user_input,
            capture_output=True,
            text=True,
            timeout=300
        )
        
        if result.returncode != 0:
            app.logger.error(f"Model error: {result.stderr}")
            return "AI summary unavailable at the moment"
        
        return result.stdout.strip()
    except subprocess.TimeoutExpired:
        return "Request timed out. Please try again."
    except Exception as e:
        app.logger.error(f"Model error: {str(e)}")
        return "Error generating summary"

@app.route('/chatmodel')
def chatmodelshow():
    return render_template('chatmodel.html')

@app.route('/ocr', methods=['POST'])
@app.route('/ocrchatmodel', methods=['POST'])
def ocrchatmodel():
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    try:
        if file.filename.lower().endswith('.pdf'):
            pages = []
            with pdfium.PdfDocument(file.read()) as document:
                for page in document:
                    try:
                        bitmap = page.render(scale=2)
                        try:
                            pages.append(read_ocr_image(bitmap.to_pil()))
                        finally:
                            bitmap.close()
                    finally:
                        page.close()
            cleaned_text = "\n".join(pages).strip()
        else:
            with Image.open(file.stream) as image:
                cleaned_text = read_ocr_image(image)

        if not cleaned_text:
            return jsonify({'error': 'No text could be extracted from the image'}), 400
        
        # Get AI summary
        prompt = f"Please provide a brief line summary of the following text in english of -->:\n{cleaned_text}"
        ai_summary = get_model_response(prompt) if shutil.which("ollama") else None
        
        return jsonify({
            'filename': secure_filename(file.filename),
            'text': cleaned_text,
            'summary': ai_summary
        })
        
    except Exception as e:
        app.logger.error(f"OCR Processing Error: {str(e)}")
        return jsonify({'error': f'Error processing file: {str(e)}'}), 500

@app.route('/chatmodel', methods=['POST'])
def chatmodel():
    try:
        data = request.get_json()
        if not data or 'message' not in data:
            return jsonify({"error": "No message provided"}), 400
        
        user_input = data['message']
        if not shutil.which("ollama"):
            return jsonify({"response": "The local Ollama model is unavailable on this deployment."}), 503
        model_response = get_model_response(user_input)
        
        return jsonify({"response": model_response})
    
    except Exception as e:
        app.logger.error(f"Chat Error: {str(e)}")
        return jsonify({"error": str(e)}), 500






from flask import Flask, render_template, request, jsonify
import requests
from bs4 import BeautifulSoup



@app.route('/linkedin')
def indexx():
    return render_template('linkedin.html')

@app.route('/scrapelink', methods=['POST'])
def scrape_jobs():
    data = request.get_json()
    url = data.get('url')
    
    if not url:
        return jsonify({'success': False, 'error': 'No URL provided'}), 400

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
    }
    
    response = requests.get(url, headers=headers)
    if response.status_code != 200:
        return jsonify({'success': False, 'error': 'Failed to fetch data from LinkedIn'}), 500
    
    soup = BeautifulSoup(response.text, 'html.parser')
    job_cards = soup.find_all('div', class_='base-card')  # Update class if needed
    
    jobs = []
    for card in job_cards:
        title_tag = card.find('h3', class_='base-search-card__title')
        company_tag = card.find('h4', class_='base-search-card__subtitle')
        location_tag = card.find('span', class_='job-search-card__location')
        link_tag = card.find('a', class_='base-card__full-link')
        
        if title_tag and company_tag and location_tag and link_tag:
            jobs.append({
                'title': title_tag.text.strip(),
                'company': company_tag.text.strip(),
                'location': location_tag.text.strip(),
                'apply_link': link_tag['href']
            })
    
    return jsonify({'success': True, 'jobs': jobs})












BASE_URL = "https://www.freejobalert.com"

@app.route('/api/districts')
def get_districts():
    try:
        url = f"{BASE_URL}/jk-government-jobs/"
        response = requests.get(url)
        response.raise_for_status()
        
        soup = BeautifulSoup(response.text, 'html.parser')
        table = soup.find('table', class_='table table-hover table-fixed dstable')
        
        districts = []
        if table:
            rows = table.find_all('tr')
            for row in rows:
                cells = row.find_all('td')
                for cell in cells:
                    link = cell.find('a')
                    if link:
                        district_name = link.text.strip()
                        district_url = link['href']
                        style = link.get('style', '')
                        color_match = re.search(r'background-color:\s*(#[0-9a-fA-F]+|\w+)', style)
                        color = color_match.group(1) if color_match else None
                        
                        districts.append({
                            'name': district_name,
                            'url': urljoin(BASE_URL, district_url),
                            'color': color
                        })
        
        return jsonify({
            'success': True,
            'districts': districts,
            'count': len(districts)
        })
    
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@app.route('/api/jobs/<district>')
def get_district_jobs(district):
    try:
        url = f"{BASE_URL}/search-jobs/jobs-in-{district.lower()}/"
        response = requests.get(url)
        response.raise_for_status()
        
        soup = BeautifulSoup(response.text, 'html.parser')
        content_div = soup.find('div', class_='entry-content')
        
        jobs = []
        if content_div:
            org_tabs = content_div.find_all('div', class_='org_tab')
            
            for tab in org_tabs:
                org_name = tab.find('span').text.strip() if tab.find('span') else "Unknown Organization"
                table = tab.find('table')
                
                job_info = {
                    'organization': org_name,
                    'details': {}
                }
                
                if table:
                    rows = table.find_all('tr')
                    for row in rows:
                        cells = row.find_all('td')
                        if len(cells) >= 2:
                            key = cells[0].text.strip().replace(':', '')
                            value = cells[1].text.strip()
                            
                            if key.lower() == 'apply now':
                                link = cells[1].find('a')
                                if link:
                                    job_info['apply_url'] = urljoin(BASE_URL, link['href'])
                            else:
                                job_info['details'][key] = value
                
                jobs.append(job_info)
        
        return jsonify({
            'success': True,
            'district': district.capitalize(),
            'jobs': jobs,
            'count': len(jobs),
            'source_url': url
        })
    
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e),
            'district': district
        }), 500








































# deactivate
# python -m venv myenv
# source myenv/bin/activate






if __name__ == "__main__":
    with app.app_context():
        db.create_all()  # Ensure all tables are created
    # app.run(debug=True)
    app.run(host='0.0.0.0', port=5001)


