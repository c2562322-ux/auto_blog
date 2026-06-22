-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Create tables
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  name TEXT,
  role TEXT CHECK (role IN ('admin', 'member')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE hospitals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  doctor_names TEXT[] DEFAULT '{}',
  treatments TEXT NOT NULL DEFAULT '',
  fixed_rules TEXT NOT NULL DEFAULT '',
  forbidden_words TEXT NOT NULL DEFAULT '',
  hospital_prompt TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE example_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID REFERENCES hospitals(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  source_type TEXT CHECK (source_type IN ('original', 'corrected')),
  style_memo TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE generated_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID REFERENCES hospitals(id) ON DELETE CASCADE,
  topic TEXT,
  pattern TEXT CHECK (pattern IN ('info', 'doctor')),
  keywords TEXT[] NOT NULL DEFAULT '{}',
  target_length INTEGER,
  writing_tone TEXT,
  use_quote BOOLEAN DEFAULT FALSE,
  extra_prompt TEXT,
  generated_content TEXT NOT NULL DEFAULT '',
  edited_content TEXT NOT NULL DEFAULT '',
  char_count_generated INTEGER DEFAULT 0,
  char_count_edited INTEGER DEFAULT 0,
  version INTEGER DEFAULT 1,
  status TEXT CHECK (status IN ('draft', 'edited', 'learned', 'published')),
  status_written BOOLEAN DEFAULT FALSE,
  status_reviewed BOOLEAN DEFAULT FALSE,
  status_published BOOLEAN DEFAULT FALSE,
  publish_memo TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Apply triggers
CREATE TRIGGER update_profiles_updated_at
BEFORE UPDATE ON profiles
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_hospitals_updated_at
BEFORE UPDATE ON hospitals
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_generated_posts_updated_at
BEFORE UPDATE ON generated_posts
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- 4. Enable Row Level Security
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospitals ENABLE ROW LEVEL SECURITY;
ALTER TABLE example_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_posts ENABLE ROW LEVEL SECURITY;

-- 5. Define RLS Policies

-- Safely drop existing policies to prevent conflicts on re-run
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Admin full access on hospitals" ON hospitals;
DROP POLICY IF EXISTS "Admin full access on example_posts" ON example_posts;
DROP POLICY IF EXISTS "Admin full access on generated_posts" ON generated_posts;

-- profiles
-- Users can read their own profile
CREATE POLICY "Users can view own profile" 
ON profiles FOR SELECT 
USING (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" 
ON profiles FOR UPDATE 
USING (auth.uid() = id);

-- hospitals, example_posts, generated_posts (Admin only full access for MVP)
CREATE POLICY "Admin full access on hospitals"
ON hospitals FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
);

CREATE POLICY "Admin full access on example_posts"
ON example_posts FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
);

CREATE POLICY "Admin full access on generated_posts"
ON generated_posts FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  )
);

-- To allow admin creation trigger, we might need a trigger on auth.users, but for this MVP, users are handled manually.
