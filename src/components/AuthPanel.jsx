import { useState } from 'react'
import { Lock, Mail, LogOut, UserCheck, AlertCircle } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'

export default function AuthPanel({ session, onAuthChange }) {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    try {
      if (mode === 'signin') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (signInError) throw signInError
        setMessage('Signed in successfully.')
        if (onAuthChange) onAuthChange(data.session)
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
        })
        if (signUpError) throw signUpError
        setMessage('Account created. Check your email if confirmation is enabled.')
        if (onAuthChange) onAuthChange(data.session)
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleSignOut = async () => {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError
      setMessage('Signed out.')
      if (onAuthChange) onAuthChange(null)
    } catch (err) {
      setError(err.message || 'Sign out failed.')
    } finally {
      setLoading(false)
    }
  }

  if (session?.user) {
    return (
      <div className="card" style={{ maxWidth: '100%', minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              flex: '1 1 180px',
              minWidth: 0,
            }}
          >
            <span className="badge badge-success" style={{ maxWidth: '100%', fontSize: 11 }}>
              <UserCheck size={12} />
              Authenticated
            </span>
            <span
              className="font-mono"
              style={{
                fontSize: 12,
                minWidth: 0,
                maxWidth: '100%',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {session.user.email}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleSignOut}
            disabled={loading}
            style={{ flexShrink: 0, fontSize: 12 }}
          >
            <LogOut size={13} />
            Sign Out
          </button>
        </div>
        {message && (
          <p
            style={{
              marginTop: 10,
              fontSize: 12,
              maxWidth: '100%',
              whiteSpace: 'normal',
              overflowWrap: 'anywhere',
            }}
            className="badge badge-success"
          >
            {message}
          </p>
        )}
        {error && (
          <p
            style={{
              marginTop: 10,
              fontSize: 12,
              maxWidth: '100%',
              whiteSpace: 'normal',
              overflowWrap: 'anywhere',
            }}
            className="badge badge-danger"
          >
            <AlertCircle size={12} />
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="card" style={{ maxWidth: 460, width: '100%', minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${mode === 'signin' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ fontSize: 12 }}
          onClick={() => {
            setMode('signin')
            setError('')
            setMessage('')
          }}
        >
          Sign In
        </button>
        <button
          type="button"
          className={`btn btn-sm ${mode === 'signup' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ fontSize: 12 }}
          onClick={() => {
            setMode('signup')
            setError('')
            setMessage('')
          }}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 12 }}>
          <label className="label" htmlFor="auth-email" style={{ fontSize: 12 }}>
            Email Address
          </label>
          <div style={{ position: 'relative' }}>
            <input
              id="auth-email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="studio@example.com"
              required
              style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', fontSize: 13 }}
            />
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label className="label" htmlFor="auth-password" style={{ fontSize: 12 }}>
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            minLength={6}
            required
            style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', fontSize: 13 }}
          />
        </div>

        <button type="submit" className="btn btn-primary" style={{ width: '100%', fontSize: 13 }} disabled={loading}>
          <Lock size={14} />
          {loading ? 'Please wait...' : mode === 'signin' ? 'Sign In to Studio' : 'Register Account'}
        </button>
      </form>

      {message && (
        <div style={{ marginTop: 12 }}>
          <span className="badge badge-success" style={{ maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 12 }}>
            <Mail size={12} />
            {message}
          </span>
        </div>
      )}

      {error && (
        <div style={{ marginTop: 12 }}>
          <span className="badge badge-danger" style={{ maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 12 }}>
            <AlertCircle size={12} />
            {error}
          </span>
        </div>
      )}
    </div>
  )
}